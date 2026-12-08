import type { CompData, CompSection } from './compendium';
import type { EntryInfo, Grade } from './types';

export const GRADES: Grade[] = ['platinum', 'gold', 'silver', 'bronze'];
export const GRADE_LABEL: Record<Grade, string> = { platinum: 'Platinum', gold: 'Gold', silver: 'Silver', bronze: 'Bronze' };

/** The game's trophy list, if it has one. */
export const trophySection = (c: Pick<CompData, 'sections'>): CompSection | undefined => c.sections.find((s) => s.kind === 'trophies');

/** Trophies in the usual order: platinum first, then gold, silver, bronze; within a grade, as added. */
export function sortTrophies<T extends Pick<EntryInfo, 'grade'>>(list: T[]): T[] {
  const rank = (g?: Grade | null) => (g ? GRADES.indexOf(g) : 4);
  return list.map((t, i) => [t, i] as const).sort((a, b) => rank(a[0].grade) - rank(b[0].grade) || a[1] - b[1]).map(([t]) => t);
}

/** Ticks of a reader who is not signed in, per game, kept in this browser. */
export const localTrophyKey = (gameId: string) => 'hr:troph:' + gameId;

export type ParsedTrophy = { name: string; note: string; grade: Grade; missable: boolean; secret: boolean };

/**
 * Reads a pasted list, one trophy per line:
 *   Name - what the trophy says (gold) [missable] [hidden]
 * The separator can be -, –, —, : or |. The grade (platinum/gold/silver/bronze) can be anywhere
 * on the line, in brackets or not; lines without one are bronze. A line that is only a grade
 * ("Gold") sets the grade for the lines after it.
 */
export function parseTrophies(text: string): ParsedTrophy[] {
  const out: ParsedTrophy[] = [];
  let current: Grade = 'bronze';
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim();
    if (!line) continue;
    const only = line.toLowerCase().replace(/[^a-z]/g, '').replace(/trophies|trophy$/, '');
    if ((GRADES as string[]).includes(only)) {
      current = only as Grade;
      continue;
    }
    let grade = current;
    let missable = false;
    let secret = false;
    line = line.replace(/[([]\s*(platinum|gold|silver|bronze|missable|hidden|secret)\s*[)\]]/gi, (_m, w: string) => {
      const k = w.toLowerCase();
      if (k === 'missable') missable = true;
      else if (k === 'hidden' || k === 'secret') secret = true;
      else grade = k as Grade;
      return ' ';
    });
    // a bare grade word at the very end ("... Gold")
    line = line.replace(/\s+(platinum|gold|silver|bronze)\s*$/i, (_m, w: string) => {
      grade = w.toLowerCase() as Grade;
      return '';
    });
    const m = line.match(/^(.+?)\s+(?:[-–—|:])\s+(.+)$/) || line.match(/^(.+?)\s*[|:]\s*(.+)$/);
    const name = (m ? m[1] : line).replace(/\s+/g, ' ').trim().slice(0, 120);
    const note = (m ? m[2] : '').replace(/\s+/g, ' ').trim().slice(0, 500);
    if (name) out.push({ name, note, grade, missable, secret });
  }
  return out;
}

/** A key for @entry(...) that no other entry of the game uses. */
export function trophyKey(name: string, taken: Set<string>): string {
  const base =
    't-' +
    (name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 56) || 'trophy');
  let k = base;
  for (let i = 2; taken.has(k); i++) k = `${base}-${i}`;
  taken.add(k);
  return k;
}

/** The compendium without its trophy list, for the collectibles pages, map and counts. */
export function itemsOnly(c: CompData): CompData {
  const t = trophySection(c);
  if (!t) return c;
  const gone = new Set(t.entries.map((e) => e.key));
  const keep = <V,>(o: Record<string, V>) => Object.fromEntries(Object.entries(o).filter(([k]) => !gone.has(k)));
  return { ...c, sections: c.sections.filter((s) => s !== t), entries: keep(c.entries), linked: keep(c.linked), collected: c.collected.filter((k) => !gone.has(k)), manual: c.manual.filter((k) => !gone.has(k)) };
}
