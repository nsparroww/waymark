'use client';
// Saving collectible totals (per category or sub-category) from the browser.
import { supabaseBrowser } from './supabase/client';
import { cleanTotals, type Totals } from './entries';

const NEEDS_DB = 'The site database needs its latest update (migration 0900) first.';
const why = (m: string) => (/column|schema cache|does not exist/i.test(m) ? NEEDS_DB : m);

/** Sets (n) or clears (null) the total of a category ('' key) or one of its sub-categories. */
export async function saveTotal(sectionId: string, current: Totals, key: string, n: number | null): Promise<Totals | string> {
  const next = { ...current };
  if (n && n > 0) next[key.trim()] = Math.min(99999, Math.floor(n));
  else delete next[key.trim()];
  const { data, error } = await supabaseBrowser().from('compendium_sections').update({ totals: next }).eq('id', sectionId).select('id');
  if (error) return why(error.message);
  if (!data?.length) return 'Only the person who made this category can set its total.';
  return cleanTotals(next);
}

/** Asks for a total with the browser prompt. Returns undefined when cancelled, null to clear. */
export function askTotal(what: string, cur?: number): number | null | undefined {
  const raw = prompt(`How many ${what} are there in the whole game?\nLeave empty to stop counting.`, cur ? String(cur) : '');
  if (raw === null) return undefined;
  const n = Math.floor(Number(raw.trim()));
  if (!raw.trim()) return null;
  if (!(n > 0)) {
    alert('Type a number, e.g. 53.');
    return undefined;
  }
  return n;
}

/** "Hawk 4" → "Hawk 5", "Letter #09" → "Letter #10"; null when the name ends in no number. */
export function bumpName(name: string): string | null {
  const m = name.match(/^(.*?)(\d+)(\D{0,3})$/);
  if (!m) return null;
  const n = String(Number(m[2]) + 1).padStart(m[2].length, '0');
  return m[1] + n + m[3];
}
