'use client';
// A game map with pins, built on the shared map code (pan, pinch, zoom).
// With `onPlace`, tapping the map drops a "new" pin there and reports the spot, without resetting the zoom.
import { useEffect, useRef } from 'react';
import { mountMap } from '@/lib/map-dom';
import { pinG } from '@/lib/art';
import type { Pin } from '@/lib/types';

export type GameMap = { src: string; height: number };

export default function MapView({
  map,
  pins,
  onPlace,
  placed,
  isFound,
  toggleFound,
  filters = false,
}: {
  map: GameMap;
  pins: Pin[];
  onPlace?: (x: number, y: number) => void;
  placed?: { x: number; y: number } | null;
  isFound?: (id: string) => boolean;
  toggleFound?: (id: string) => void;
  filters?: boolean;
}) {
  const el = useRef<HTMLDivElement>(null);
  const cb = useRef({ onPlace, isFound, toggleFound });
  useEffect(() => {
    cb.current = { onPlace, isFound, toggleFound };
  });
  const pinKey = JSON.stringify(pins);

  useEffect(() => {
    if (!el.current) return;
    const api = mountMap(
      el.current,
      { map: { kind: 'image', src: map.src, height: map.height }, pins: JSON.parse(pinKey) as Pin[] },
      {
        filters,
        info: true,
        // always wired, so a handler that is added later (e.g. after picking what to place) still gets taps
        onPlace: (x, y) => cb.current.onPlace?.(x, y),
        isFound: cb.current.isFound ? (id) => !!cb.current.isFound?.(id) : undefined,
        toggleFound: cb.current.toggleFound ? (id) => cb.current.toggleFound?.(id) : undefined,
      },
    );
    return () => api.destroy();
  }, [map.src, map.height, pinKey, filters]);

  // The pin being placed is drawn straight into the map, so placing never resets the zoom.
  useEffect(() => {
    const g = el.current?.querySelector('g.pins');
    if (!g) return;
    g.querySelector('[data-id="__new"]')?.remove();
    const svg = el.current!.querySelector('svg')!;
    if (placed) {
      const vb = svg.viewBox.baseVal;
      const k = Math.max(vb.width / (svg.clientWidth || 1), vb.height / (svg.clientHeight || 1));
      g.insertAdjacentHTML('beforeend', pinG({ id: '__new', x: placed.x, y: placed.y, cat: 'boss' }, map.height, k));
    }
  }, [placed, map.height, pinKey]);

  return <div ref={el} className="mapview" />;
}
