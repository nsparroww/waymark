// Interactive SVG map: pan, zoom (wheel, buttons, pinch), category filters, pin selection.
import { esc, pinCat, pinCats } from './format';
import { HOLLOW, pinG } from './art';
import { mediaUrl } from './media';
import type { GuideDoc, Pin } from './types';

export type MapOpts = {
  filters?: boolean;
  info?: boolean;
  isFound?: (id: string) => boolean;
  toggleFound?: (id: string) => void;
  onGo?: (id: string) => void;
  onPlace?: (x: number, y: number) => void;
  onSelect?: (p: Pin | undefined) => void;
};
export type MapApi = { select: (id: string, fromMap?: boolean) => void; refresh: () => void; destroy: () => void };

const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode) => [...r.querySelectorAll<T>(s)];

export function mapBG(g: Pick<GuideDoc, 'map'>) {
  const m = g.map;
  if (!m) return '';
  if (m.kind === 'builtin') return HOLLOW;
  return `<rect width="1000" height="${m.height}" fill="var(--m-land)"/><image href="${esc(mediaUrl(m.src))}" width="1000" height="${m.height}"/>`;
}

export function mountMap(el: HTMLElement, g: Pick<GuideDoc, 'map' | 'pins' | 'setup'>, o: MapOpts = {}): MapApi {
  const H = g.map?.height || 640,
    W = 1000,
    pins = g.pins || [];
  const CATS = pinCats(g);
  const cats = Object.keys(CATS).filter((c) => pins.some((p) => p.cat === c));
  el.innerHTML = `<div class="mapw">${o.filters !== false ? `<div class="chips mfil">${cats.map((c) => `<button type="button" class="chip" aria-pressed="true" data-cat="${c}" style="--c:${CATS[c].c}"><i></i>${CATS[c].label} ${pins.filter((p) => p.cat === c).length}</button>`).join('')}</div>` : ''}<div class="mapbox"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Interactive map; drag to pan, scroll or pinch to zoom">${mapBG(g)}<g class="pins">${pins.map((p) => pinG(p, H, 1, pinCat(g, p.cat).c)).join('')}</g></svg><div class="mapctl"><button type="button" data-z="in" aria-label="Zoom in">+</button><button type="button" data-z="out" aria-label="Zoom out">−</button><button type="button" data-z="fit" aria-label="Reset view" style="font-size:13px">Fit</button></div></div>${o.info !== false ? '<div class="pininfo mute">Tap a pin to see what is there.</div>' : ''}</div>`;
  const svg = el.querySelector('svg') as SVGSVGElement;
  const vb = { x: 0, y: 0, w: W, h: H };
  const pts = new Map<number, { x: number; y: number }>();
  let drag: { pin: Element | null; moved: number; sx: number; sy: number; d: number } | null = null;
  const scale = () => Math.max(vb.w / (svg.clientWidth || 1), vb.h / (svg.clientHeight || 1));
  const set = () => {
    svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
    const k = scale().toFixed(3);
    $$('.ps', svg).forEach((n) => n.setAttribute('transform', `scale(${k})`));
  };
  const clamp = () => {
    vb.w = Math.min(W, Math.max(W / 8, vb.w));
    vb.h = (vb.w * H) / W;
    vb.x = Math.min(W - vb.w, Math.max(0, vb.x));
    vb.y = Math.min(H - vb.h, Math.max(0, vb.y));
  };
  const toSvg = (cx: number, cy: number) => {
    const m = svg.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const p = new DOMPoint(cx, cy).matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };
  const zoomAt = (x: number, y: number, f: number) => {
    const nw = Math.min(W, Math.max(W / 8, vb.w * f)),
      r = nw / vb.w;
    vb.x = x - (x - vb.x) * r;
    vb.y = y - (y - vb.y) * r;
    vb.w = nw;
    clamp();
    set();
  };
  svg.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const p = toSvg(e.clientX, e.clientY);
      zoomAt(p.x, p.y, e.deltaY > 0 ? 1.18 : 1 / 1.18);
    },
    { passive: false },
  );
  svg.addEventListener('pointerdown', (e) => {
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    drag = { pin: (e.target as Element).closest('.pin'), moved: 0, sx: e.clientX, sy: e.clientY, d: 0 };
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      drag.d = Math.hypot(a.x - b.x, a.y - b.y);
    }
  });
  svg.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId) || !drag) return;
    const prev = pts.get(e.pointerId)!;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    drag.moved = Math.max(drag.moved, Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy));
    if (pts.size === 1) {
      if (drag.moved < 4) return;
      try {
        svg.setPointerCapture(e.pointerId);
      } catch {}
      const k = scale();
      vb.x -= (e.clientX - prev.x) * k;
      vb.y -= (e.clientY - prev.y) * k;
      clamp();
      set();
    } else if (pts.size === 2) {
      const [a, b] = [...pts.values()],
        d = Math.hypot(a.x - b.x, a.y - b.y);
      if (drag.d) {
        const c = toSvg((a.x + b.x) / 2, (a.y + b.y) / 2);
        zoomAt(c.x, c.y, drag.d / d);
      }
      drag.d = d;
      drag.moved = 99;
    }
  });
  const up = (e: PointerEvent) => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (drag && pts.size === 0) {
      if (drag.moved < 6) {
        if (drag.pin) select((drag.pin as HTMLElement).dataset.id!, true);
        else if (o.onPlace) {
          const p = toSvg(e.clientX, e.clientY);
          o.onPlace(Math.min(1, Math.max(0, p.x / W)), Math.min(1, Math.max(0, p.y / H)));
        }
      }
      drag = null;
    }
  };
  svg.addEventListener('pointerup', up);
  svg.addEventListener('pointercancel', up);
  $$<HTMLButtonElement>('[data-z]', el).forEach(
    (b) =>
      (b.onclick = () => {
        if (b.dataset.z === 'fit') {
          vb.x = 0;
          vb.y = 0;
          vb.w = W;
          clamp();
          set();
        } else zoomAt(vb.x + vb.w / 2, vb.y + vb.h / 2, b.dataset.z === 'in' ? 0.7 : 1 / 0.7);
      }),
  );
  $$<HTMLButtonElement>('.mfil .chip', el).forEach(
    (b) =>
      (b.onclick = () => {
        const on = b.getAttribute('aria-pressed') !== 'true';
        b.setAttribute('aria-pressed', String(on));
        b.classList.toggle('off', !on);
        svg.classList.toggle('h-' + b.dataset.cat, !on);
      }),
  );
  const info = el.querySelector('.pininfo') as HTMLElement | null;
  function select(id: string, fromMap = false) {
    $$('.pin', svg).forEach((n) => n.classList.toggle('sel', (n as HTMLElement).dataset.id === id));
    const p = pins.find((p) => p.id === id);
    if (!p || !info) {
      o.onSelect?.(p);
      return;
    }
    const c = pinCat(g, p.cat),
      found = o.isFound?.(id);
    info.classList.remove('mute');
    info.innerHTML = `<span class="badge" style="--c:${c.c}">${c.label}</span><h3>${esc(p.label)}</h3>${p.note ? `<p style="margin:0 0 10px">${esc(p.note)}</p>` : ''}<div class="acts">${o.isFound ? `<button type="button" class="btn sm ${found ? '' : 'pri'}" data-a="f">${found ? 'Found: undo' : 'Mark found'}</button>` : ''}${o.onGo ? `<button type="button" class="btn sm" data-a="g">Go to step</button>` : ''}</div>`;
    const f = info.querySelector<HTMLButtonElement>('[data-a=f]');
    if (f)
      f.onclick = () => {
        o.toggleFound!(id);
        refresh();
        select(id, true);
      };
    const gb = info.querySelector<HTMLButtonElement>('[data-a=g]');
    if (gb) gb.onclick = () => o.onGo!(id);
    if (!fromMap) {
      if (vb.w > W * 0.6) vb.w = W * 0.5;
      vb.h = (vb.w * H) / W;
      vb.x = p.x * W - vb.w / 2;
      vb.y = p.y * H - vb.h / 2;
      clamp();
      set();
    }
  }
  function refresh() {
    if (!o.isFound) return;
    $$('.pin', svg).forEach((n) => n.classList.toggle('found', !!o.isFound!((n as HTMLElement).dataset.id!)));
  }
  const ro = new ResizeObserver(set);
  ro.observe(svg);
  set();
  refresh();
  return { select, refresh, destroy: () => ro.disconnect() };
}
