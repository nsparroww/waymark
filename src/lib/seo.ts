// Search-friendly wording and structured data (JSON-LD) for Google.
import { SITE } from './site';

const ROMAN: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12, XIII: 13, XIV: 14, XV: 15, XVI: 16 };

/**
 * The name players type into Google: "Grand Theft Auto VI" → "GTA 6", "Final Fantasy VII" →
 * "Final Fantasy 7". Null when it would be the same as the name.
 */
export function searchName(name: string): string | null {
  const m = name.match(/^(.*?)\s+([IVX]+)(\b.*)$/);
  if (!m || !ROMAN[m[2]]) return null;
  const words = m[1].split(/\s+/).filter(Boolean);
  // three or more words read as initials (Grand Theft Auto → GTA), shorter names stay spelled out
  const base = words.length >= 3 && words.every((w) => /^[A-Z]/.test(w)) ? words.map((w) => w[0]).join('') : m[1];
  return `${base} ${ROMAN[m[2]]}${m[3]}`.trim();
}

/** "GTA 6" for titles when there is one, else the full name. */
export const shortGame = (name: string) => searchName(name) || name;

/** "Grand Theft Auto VI (GTA 6)" for descriptions, so both spellings appear. */
export const bothNames = (name: string) => {
  const s = searchName(name);
  return s ? `${name} (${s})` : name;
};

export const abs = (path: string) => new URL(path, SITE).toString();

export function breadcrumbs(items: [string, string][]) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: abs(path) })),
  };
}

/** One <script type="application/ld+json"> with any number of things in a graph. */
export function ldJson(...things: object[]) {
  // "<" escaped so text from guides can never close the script tag
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': things }).replace(/</g, '\\u003c');
}
