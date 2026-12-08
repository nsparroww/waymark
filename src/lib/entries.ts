import type { Detail } from './types';

/** Suggested labels for an entry's extra details. */
export const DETAIL_IDEAS = ['Style', 'Era', 'Price', 'Unlocks', 'Reward', 'Rarity', 'Brand', 'Manufacturer', 'Class', 'Top speed', 'Damage', 'Ammo', 'Mission', 'Chapter', 'Missable'];

/** Keeps up to 16 non-empty label/value pairs, trimmed. */
export function cleanDetails(raw: unknown): Detail[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((d) => ({ k: String(d?.k ?? '').trim().slice(0, 40), v: String(d?.v ?? '').trim().slice(0, 200) }))
    .filter((d) => d.k && d.v)
    .slice(0, 16);
}

/** Shared mapping from a compendium_entries row. */
export const entryFields = (e: Record<string, unknown>) => ({
  image: (e.image as string | null) ?? null,
  details: cleanDetails(e.details),
});
