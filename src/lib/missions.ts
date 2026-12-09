// A guide's top-level parts ("# Mission name"), each with its own page for search engines.
import { isChapter, slug } from './format';

export type Mission = { title: string; slug: string; body: string; steps: number };

export function missions(body: string): Mission[] {
  const out: Mission[] = [];
  let cur: Mission | null = null;
  let box = false;
  for (const line of String(body || '').split(/\r?\n/)) {
    const t = line.trim();
    if (/^:::\w/.test(t)) box = true;
    else if (t === ':::') box = false;
    const m = !box && t.match(/^#\s+(.+)$/);
    if (m) {
      const title = m[1].replace(/@(entry|pin|tag)\([^)]*\)/g, '').trim();
      if (isChapter(title)) {
        // "# Chapter 1" groups the missions after it; it has no page of its own
        cur = null;
        continue;
      }
      let s = slug(title) || 'part',
        n = 2;
      while (out.some((x) => x.slug === s)) s = (slug(title) || 'part') + '-' + n++;
      cur = { title, slug: s, body: '', steps: 0 };
      out.push(cur);
      continue;
    }
    if (!cur) continue;
    cur.body += line + '\n';
    if (/^[-*] \[[ x]\]/i.test(t)) cur.steps++;
  }
  return out.filter((x) => x.body.trim());
}
