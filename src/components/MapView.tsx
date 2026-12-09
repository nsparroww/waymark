'use client';
// Game map built on Leaflet: deep zoom over image tiles (or a single image), coloured pins,
// clustering when zoomed out, popups with "mark found", and tap-to-place.
// Positions are stored as 0–1 fractions of the map's width and height, so they survive a map upgrade.
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import { useEffect, useRef } from 'react';
import type * as Leaflet from 'leaflet';
import { esc } from '@/lib/format';
import { mediaUrl } from '@/lib/media';

export type GameMap = { src: string; height: number; tiles?: string | null; width?: number | null; heightPx?: number | null; maxZoom?: number | null };
export type MapPin = { id: string; x: number; y: number; label: string; note?: string; color?: string; group?: string; href?: string; image?: string | null };

type Props = {
  map: GameMap;
  pins: MapPin[];
  onPlace?: (x: number, y: number) => void;
  placed?: { x: number; y: number } | null;
  isFound?: (id: string) => boolean;
  toggleFound?: (id: string) => void;
  /** pin to open and centre on */
  focus?: string | null;
  /** centre on the focused pin without opening its pop-up */
  quiet?: boolean;
  className?: string;
};

type LWithCluster = typeof Leaflet & { markerClusterGroup: (o?: object) => Leaflet.LayerGroup };
let loading: Promise<LWithCluster> | null = null;
function loadLeaflet() {
  // markercluster attaches itself to a global L, so Leaflet is put on window first
  loading ||= import('leaflet').then(async (m) => {
    const L = (m.default || m) as LWithCluster;
    (window as unknown as { L: typeof Leaflet }).L = L;
    await import('leaflet.markercluster');
    return L;
  });
  return loading;
}

/** Tile sets upscaled from a smaller original: past this zoom they show only upscaler blur, so zoom stops there.
 *  Keyed by tile folder, so tiling a sharper image (a new folder) lifts the cap by itself. */
const SHARP_ZOOM: Record<string, number> = {
  '/maps/gta-vi-leonida': 4, // the official Leonida map upscaled 4x
};

/** The map's pixel space at its deepest zoom: real tiles, or a virtual size for a single image.
 *  `top` is the deepest zoom the reader may go to. */
function space(map: GameMap) {
  if (map.tiles && map.width && map.heightPx && map.maxZoom != null) {
    const z = map.maxZoom;
    return { W: map.width, H: map.heightPx, z, top: Math.min(z, SHARP_ZOOM[map.tiles] ?? z), tiled: true };
  }
  // a single image: past its own detail it only gets blurrier
  return { W: 2048, H: Math.round((2048 * map.height) / 1000), z: 3, top: 5, tiled: false };
}

const pinHtml = (color: string, found: boolean, n = 1) =>
  `<span class="lpin${found ? ' found' : ''}" style="--c:${esc(color)}">${n > 1 ? `<i class="lpin-n">${n}</i>` : ''}<svg viewBox="-13 -38 26 39" width="22" height="33" aria-hidden="true"><path d="M0 0C-6-9-12-15-12-23a12 12 0 1 1 24 0C12-15 6-9 0 0Z" fill="var(--c)" stroke="#fff" stroke-width="2"/><circle cy="-23" r="5" fill="#fff"/><path class="tick" d="M-5-23l3.5 3.5L5-27" fill="none" stroke="var(--c)" stroke-width="3" stroke-linecap="round"/></svg></span>`;

/** Paints the area around the map in the colour of the image's bottom-left corner (usually sea),
 *  so a map that does not fill the screen blends in instead of sitting on a dark frame. */
function matchEdge(node: HTMLElement, src: string) {
  const im = new Image();
  im.crossOrigin = 'anonymous';
  im.onload = () => {
    try {
      const c = document.createElement('canvas');
      c.width = c.height = 4;
      const ctx = c.getContext('2d')!;
      const s = Math.max(4, Math.round(im.width / 100));
      ctx.drawImage(im, 2, im.height - s - 2, s, s, 0, 0, 4, 4);
      const d = ctx.getImageData(0, 0, 4, 4).data;
      let r = 0,
        g = 0,
        b = 0;
      for (let i = 0; i < d.length; i += 4) {
        r += d[i];
        g += d[i + 1];
        b += d[i + 2];
      }
      node.style.setProperty('background', `rgb(${Math.round(r / 16)} ${Math.round(g / 16)} ${Math.round(b / 16)})`, 'important');
    } catch {
      // the image host did not allow reading pixels: keep the default colour
    }
  };
  im.src = src;
}

type State = { L?: LWithCluster; m?: Leaflet.Map; cluster?: Leaflet.LayerGroup; placed?: Leaflet.Marker; ro?: ResizeObserver; undim?: () => void; markers: Map<string, Leaflet.Marker> };

export default function MapView({ map, pins, onPlace, placed, isFound, toggleFound, focus, quiet, className = '' }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const st = useRef<State>({ markers: new Map() });
  const cb = useRef({ onPlace, isFound, toggleFound });
  useEffect(() => {
    cb.current = { onPlace, isFound, toggleFound };
  });
  const sp = space(map);
  const mapKey = `${map.src}|${map.tiles}|${sp.W}|${sp.H}|${sp.z}`;

  // Runs `draw` now if the map exists, otherwise as soon as it is ready.
  const whenReady = (draw: () => void) => {
    if (st.current.m) {
      draw();
      return;
    }
    const node = el.current;
    node?.addEventListener('wm-map-ready', draw, { once: true });
    return () => node?.removeEventListener('wm-map-ready', draw);
  };

  // create the map once per map image
  useEffect(() => {
    let dead = false;
    const s = st.current;
    loadLeaflet().then((L) => {
      if (dead || !el.current) return;
      const { W, H, z, top, tiled } = space(map);
      const m = L.map(el.current, { crs: L.CRS.Simple, minZoom: -6, maxZoom: top, zoomSnap: 0.25, zoomControl: true, attributionControl: false, maxBoundsViscosity: 0.8 });
      const bounds = L.latLngBounds(m.unproject([0, H], z), m.unproject([W, 0], z));
      if (tiled) {
        const url = mediaUrl(`${map.tiles}/0/0/0.jpg`).replace(/\/0\/0\/0\.jpg$/, '/{z}/{x}/{y}.jpg');
        // on high-density screens draw each tile at half size, one zoom level deeper, so it stays sharp
        // (done by hand: Leaflet's detectRetina also clamps the layer's zoom range, which blanks the map)
        const hd = window.devicePixelRatio > 1.5 ? 1 : 0;
        L.tileLayer(url, { tileSize: 256 >> hd, zoomOffset: hd, minZoom: -6, maxZoom: top, maxNativeZoom: z - hd, minNativeZoom: -hd, noWrap: true, bounds }).addTo(m);
      } else L.imageOverlay(mediaUrl(map.src), bounds).addTo(m);
      m.fitBounds(bounds);
      m.setMinZoom(m.getZoom() - 0.5);
      m.setMaxBounds(bounds.pad(0.15));
      // dim map toggle (for playing at night); one setting for every map, kept in this browser
      const Dim = L.Control.extend({
        onAdd() {
          const b = L.DomUtil.create('button', 'mapdim');
          b.type = 'button';
          b.textContent = '◐';
          b.title = 'Dim the map (for playing at night)';
          b.setAttribute('aria-label', 'Dim the map');
          L.DomEvent.disableClickPropagation(b);
          b.onclick = () => {
            localStorage.setItem('wm:mapdim', localStorage.getItem('wm:mapdim') === '1' ? '0' : '1');
            dispatchEvent(new Event('wm-mapdim'));
          };
          return b;
        },
      });
      new Dim({ position: 'topright' }).addTo(m);
      const dim = () => {
        const on = localStorage.getItem('wm:mapdim') === '1';
        el.current?.classList.toggle('dim', on);
        el.current?.querySelector('.mapdim')?.setAttribute('aria-pressed', String(on));
      };
      dim();
      addEventListener('wm-mapdim', dim);
      s.undim = () => removeEventListener('wm-mapdim', dim);
      m.on('click', (e: Leaflet.LeafletMouseEvent) => {
        if (!cb.current.onPlace) return;
        const p = m.project(e.latlng, z);
        const x = p.x / W,
          y = p.y / H;
        if (x >= 0 && x <= 1 && y >= 0 && y <= 1) cb.current.onPlace(x, y);
      });
      s.L = L;
      s.m = m;
      s.cluster = L.markerClusterGroup({
        maxClusterRadius: 44,
        showCoverageOnHover: false,
        disableClusteringAtZoom: top,
        spiderfyOnMaxZoom: true,
        // count items, not markers: one marker can hold several items pinned on the same spot
        iconCreateFunction: (c: { getAllChildMarkers: () => Leaflet.Marker[] }) => {
          const n = c.getAllChildMarkers().reduce((t, mk) => t + ((mk.options as { n?: number }).n || 1), 0);
          return L.divIcon({ html: `<div><span>${n}</span></div>`, className: 'marker-cluster', iconSize: L.point(40, 40) });
        },
      }).addTo(m);
      // a container that changes size (bottom sheets, full screen) needs a re-measure
      s.ro = new ResizeObserver(() => m.invalidateSize());
      s.ro.observe(el.current);
      matchEdge(el.current, mediaUrl(map.src));
      el.current.dispatchEvent(new Event('wm-map-ready'));
    });
    return () => {
      dead = true;
      s.ro?.disconnect();
      s.undim?.();
      s.m?.remove();
      s.m = s.cluster = s.placed = undefined;
      s.markers.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rebuilt only when the map image itself changes
  }, [mapKey]);

  // pins: redrawn in place, so zoom and position are kept
  const pinKey = JSON.stringify(pins);
  useEffect(
    () =>
      whenReady(() => {
        const { L, m, cluster } = st.current;
        if (!L || !m || !cluster) return;
        const { W, H, z } = space(map);
        cluster.clearLayers();
        st.current.markers.clear();
        // items pinned on exactly the same spot share one marker, with a count and a list in its popup
        const spots = new Map<string, MapPin[]>();
        for (const p of JSON.parse(pinKey) as MapPin[]) {
          const k = `${p.x.toFixed(5)},${p.y.toFixed(5)}`;
          spots.set(k, [...(spots.get(k) || []), p]);
        }
        for (const group of spots.values()) {
          const p = group[0];
          const n = group.length;
          const allFound = group.every((g) => cb.current.isFound?.(g.id));
          const mk = L.marker(m.unproject([p.x * W, p.y * H], z), {
            icon: L.divIcon({ className: 'lpin-wrap', html: pinHtml(p.color || '#0f8a8a', allFound, n), iconSize: [22, 33], iconAnchor: [11, 33], popupAnchor: [0, -29] }),
            title: n > 1 ? `${n} here: ${group.map((g) => g.label).join(', ')}` : p.label,
            n,
          } as Leaflet.MarkerOptions);
          const item = (g: MapPin) => {
            const f = !!cb.current.isFound?.(g.id);
            const img = n === 1 && g.image ? mediaUrl(g.image) : '';
            return `<div class="lpop-i" data-id="${esc(g.id)}">${img ? `<img class="lpop-img" src="${esc(img)}" alt="">` : ''}${g.group ? `<div class="lpop-g" style="--c:${esc(g.color || '#0f8a8a')}">${esc(g.group)}</div>` : ''}<b>${esc(g.label)}</b>${g.note ? `<p>${esc(g.note)}</p>` : ''}<div class="lpop-a">${cb.current.toggleFound ? `<button type="button" class="btn sm ${f ? '' : 'pri'}">${f ? 'Found · undo' : 'Mark found'}</button>` : ''}${g.href ? `<a class="btn sm" href="${esc(g.href)}">Details</a>` : ''}</div></div>`;
          };
          mk.bindPopup(() => {
            const div = document.createElement('div');
            div.className = 'lpop' + (n > 1 ? ' lpop-many' : '');
            div.innerHTML = (n > 1 ? `<div class="lpop-h">${n} in this spot</div>` : '') + group.map(item).join('');
            div.querySelectorAll<HTMLElement>('.lpop-i').forEach((row) =>
              row.querySelector('button')?.addEventListener('click', () => {
                cb.current.toggleFound?.(row.dataset.id!);
                mk.closePopup();
              }),
            );
            return div;
          });
          // while placing, tapping a pin puts the new item on exactly the same spot instead of opening it
          const openPopup = (mk as unknown as { _openPopup: Leaflet.LeafletEventHandlerFn })._openPopup;
          mk.off('click', openPopup);
          mk.on('click', (e) => {
            if (cb.current.onPlace) cb.current.onPlace(p.x, p.y);
            else openPopup.call(mk, e);
          });
          cluster.addLayer(mk);
          for (const g of group) st.current.markers.set(g.id, mk);
        }
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pins are compared by value; isFound changes when found state does
    [pinKey, mapKey, isFound],
  );

  // the pin being placed
  useEffect(
    () =>
      whenReady(() => {
        const { L, m } = st.current;
        if (!L || !m) return;
        st.current.placed?.remove();
        st.current.placed = undefined;
        if (!placed) return;
        const { W, H, z } = space(map);
        st.current.placed = L.marker(m.unproject([placed.x * W, placed.y * H], z), {
          icon: L.divIcon({ className: 'lpin-wrap new', html: pinHtml('#c53030', false), iconSize: [22, 33], iconAnchor: [11, 33] }),
          interactive: false,
          zIndexOffset: 1000,
        }).addTo(m);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- placement compared by value
    [placed?.x, placed?.y, mapKey],
  );

  // open one pin
  useEffect(() => {
    if (!focus) return;
    const t = setTimeout(() => {
      const mk = st.current.markers.get(focus);
      const c = st.current.cluster as unknown as { zoomToShowLayer?: (l: Leaflet.Layer, cb: () => void) => void } | undefined;
      const m = st.current.m;
      if (mk && quiet && m) m.setView(mk.getLatLng(), Math.min(m.getMaxZoom(), m.getZoom() + 2), { animate: false });
      else if (mk && c?.zoomToShowLayer) c.zoomToShowLayer(mk, () => mk.openPopup());
    }, 80);
    return () => clearTimeout(t);
  }, [focus, pinKey, quiet]);

  return <div ref={el} className={'lmap ' + (onPlace ? 'placing ' : '') + className} />;
}
