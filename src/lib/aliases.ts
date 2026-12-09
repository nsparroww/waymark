// Short names players type: "gta 6", "gtavi", "botw", "loz totk", "gta sa"…
// A query is turned into the few spellings it could mean, and search tries each one.

const ROMAN = ['', 'i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x'];
const SMALL = new Set(['the', 'of', 'a', 'an', 'to', 'and']);

export const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9%]+/g, ' ')
    .trim();

const initials = (s: string) =>
  norm(s)
    .split(' ')
    .filter(Boolean)
    .map((w) => w[0])
    .join('');

/** "6" ⇄ "vi" for every number word in the query. */
function numerals(q: string): string[] {
  const words = q.split(' ');
  const swapped = words.map((w) => (/^\d+$/.test(w) && +w > 0 && +w <= 10 ? ROMAN[+w] : ROMAN.indexOf(w) > 0 ? String(ROMAN.indexOf(w)) : w));
  // "gta6", "gtavi": split a number stuck to the end of a short word
  const split = words.map((w) => w.replace(/^([a-z]{2,5})(\d{1,2}|ii|iii|iv|vi|vii|viii)$/, '$1 $2'));
  return [swapped.join(' '), split.join(' ')];
}

export type NamedGame = { name: string; series?: string | null };

/**
 * Every spelling a query could mean, the query itself first. Uses the game list to know which
 * short names exist: series initials ("gta", "loz", "tloz") and subtitle initials ("botw", "oot", "vc").
 */
export function expandQuery(raw: string, games: NamedGame[]): string[] {
  const q = norm(raw);
  if (!q) return [];
  const out = new Set<string>([q]);
  const series = new Map<string, string>();
  const subs = new Map<string, string>();
  for (const g of games) {
    const s = (g.series || g.name.split(':')[0]).trim();
    const full = norm(s);
    const ini = initials(s);
    if (ini.length >= 2 && full.includes(' ')) series.set(ini, full);
    const noThe = full.replace(/^the /, '');
    if (noThe !== full) series.set(initials(noThe), noThe);
    // the part after the series name: "Breath of the Wild", "Vice City", "San Andreas"
    const rest = g.name.slice(g.name.toLowerCase().startsWith(s.toLowerCase()) ? s.length : 0).replace(/^[\s:–-]+/, '');
    const words = norm(rest).split(' ').filter(Boolean);
    if (words.length >= 2 && !words.every((w) => SMALL.has(w))) subs.set(words.map((w) => w[0]).join(''), norm(rest));
  }
  const expandWords = (s: string) => {
    const words = s.split(' ');
    let changed = false;
    const next = words.map((w, i) => {
      // only short names that are not words of the query's own text elsewhere
      if (series.has(w) && (i === 0 || words.length === 1)) {
        changed = true;
        return series.get(w)!;
      }
      // "botw" alone, or "gta vc" / "loz botw" after a series name
      if (subs.has(w) && w.length >= (i > 0 ? 2 : 3)) {
        changed = true;
        return subs.get(w)!;
      }
      return w;
    });
    return changed ? next.join(' ') : null;
  };
  for (const v of [q, ...numerals(q)]) {
    out.add(v);
    const e = expandWords(v);
    if (e) {
      out.add(e);
      for (const n of numerals(e)) out.add(n);
    }
  }
  return [...out].filter(Boolean).slice(0, 8);
}

const isNum = (w: string) => /^\d+$/.test(w) || ROMAN.indexOf(w) > 0;

/** Every word of the query is in the text; a number ("6", "vi") must be a whole word there. */
export function matches(text: string, q: string): boolean {
  const t = ' ' + norm(text) + ' ';
  return q.split(' ').every((w) => (isNum(w) ? t.includes(' ' + w + ' ') : t.includes(w)));
}

export const matchesAny = (text: string, qs: string[]) => qs.some((q) => matches(text, q));
