import type { GameMap } from '@/components/MapView';

/** A game_maps row as the map component wants it. */
export const toGameMap = (m: Record<string, unknown> | null | undefined, userId?: string): (GameMap & { mine: boolean }) | null =>
  m
    ? {
        src: m.src as string,
        height: m.height as number,
        tiles: (m.tiles as string | null) ?? null,
        width: (m.width as number | null) ?? null,
        heightPx: (m.height_px as number | null) ?? null,
        maxZoom: (m.max_zoom as number | null) ?? null,
        mine: !!userId && m.created_by === userId,
      }
    : null;
