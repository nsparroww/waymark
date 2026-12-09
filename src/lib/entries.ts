import type { Detail, Grade } from './types';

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
  num: typeof e.num === 'number' ? e.num : null,
  by: (e.by as { username?: string } | null | undefined)?.username ?? null,
  grade: (['platinum', 'gold', 'silver', 'bronze'].includes(e.grade as string) ? e.grade : null) as Grade | null,
  missable: !!e.missable,
  secret: !!e.secret,
});

/** Collectible totals of a category: '' is the whole category, any other key a sub-category. */
export type Totals = Record<string, number>;

export function cleanTotals(raw: unknown): Totals {
  const t: Totals = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return t;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const n = Math.floor(Number(v));
    if (n > 0 && n < 100000) t[k.trim().slice(0, 60)] = n;
  }
  return t;
}

type Countable = { sectionId: string; category: string; num?: number | null };

/** The group an entry counts in, or null when no total covers it. */
export function countGroup(totals: Totals | undefined, sectionId: string, sub: string): { key: string; total: number; label: string } | null {
  if (!totals) return null;
  const s = sub.trim();
  if (s && totals[s]) return { key: sectionId + '|' + s, total: totals[s], label: s };
  if (totals['']) return { key: sectionId + '|', total: totals[''], label: '' };
  return null;
}

/**
 * Gives each entry its "n/total" from the totals of its category. Entries must be in the
 * order they were added: the number is the hand-set one, else the place in that order.
 */
export function applyCounts<T extends Countable>(list: T[], totals: Record<string, Totals>): (T & { count?: string; nth?: number; of?: number })[] {
  const seen = new Map<string, number>();
  return list.map((e) => {
    const g = countGroup(totals[e.sectionId], e.sectionId, e.category || '');
    // a number set by hand still shows while the category has no total yet ("#3")
    if (!g) return e.num && e.num > 0 ? { ...e, nth: e.num, count: `#${e.num}` } : e;
    const auto = (seen.get(g.key) || 0) + 1;
    seen.set(g.key, auto);
    const nth = e.num && e.num > 0 ? e.num : auto;
    return { ...e, nth, of: g.total, count: `${nth}/${g.total}` };
  });
}

/** The number the next entry added to this category / sub-category would get. */
export function nextCount(list: Countable[], totals: Record<string, Totals>, sectionId: string, sub: string): { nth: number; total: number; label: string } | null {
  const g = countGroup(totals[sectionId], sectionId, sub);
  if (!g) return null;
  const n = list.filter((e) => countGroup(totals[e.sectionId], e.sectionId, e.category || '')?.key === g.key).length;
  return { nth: n + 1, total: g.total, label: g.label };
}

/** Strips a hand-typed count such as "(3/53)", "#3/53" or "3 of 53" from an entry name. */
export function stripCount(name: string): string {
  return name.replace(/\s*[(\[]?#?\s*\d+\s*(?:\/|of)\s*\d+\s*[)\]]?\s*$/i, '').replace(/^\s*#?\d+\s*(?:\/|of)\s*\d+\s*[-–:.]?\s*/i, '').trim() || name;
}

/**
 * A "Where" with a hand-typed count in it ("2/26", "Mandy’s House (3/18)") loses the count: the
 * number belongs to the entry, not to its location. A Where that is only a count becomes empty.
 */
export function cleanWhere(where: string | null | undefined): string {
  const w = String(where ?? '').trim();
  if (!w) return '';
  if (/^[(\[]?#?\s*\d+\s*(?:\/|of)\s*\d+\s*[)\]]?$/i.test(w)) return '';
  return w
    .replace(/\s*[-–—,]?\s*[(\[]?#?\s*\d+\s*\/\s*\d+\s*[)\]]?\s*$/, '')
    .replace(/^[(\[]?#?\s*\d+\s*\/\s*\d+\s*[)\]]?\s*[-–—:,.]?\s*/, '')
    .trim();
}

/** The number in a Where that is only a count ("4/26" → 4): the author's own numbering for the entry. */
export function whereNum(where: string | null | undefined): number | null {
  const m = String(where ?? '').trim().match(/^[(\[]?#?\s*(\d+)\s*(?:\/|of)\s*\d+\s*[)\]]?$/i);
  const n = m ? Number(m[1]) : 0;
  return n > 0 && n < 100000 ? n : null;
}
