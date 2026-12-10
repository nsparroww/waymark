// "Import a guide": turns a guide written elsewhere into HundroRun markup, so a writer with an existing
// guide is up and running in minutes. Handles the common shapes:
//   - GameFAQs-style plain text: ===== rules, underlined or ALL-CAPS headings, a table of contents,
//     section codes like [SEC3], text hard-wrapped at ~78 columns, "* " / "o " / "1. " lists
//   - Markdown (Reddit, Google Docs exports, GitHub): # headings, - / * / 1. lists, **bold** header lines
// Lists become checkbox steps; "Note:/Tip:" and "Missable:/Warning:" lines become boxes; everything else is
// kept as paragraphs. Nothing is invented: unknown text stays as it was written.

export type ImportResult = { title: string; body: string; parts: number; steps: number; boxes: number };

const RULE = /^\s*([=\-*~#_+.:]\s?){4,}\s*$/; // a line drawn with = - * ~ # _ + . or :
const TOC_LEADER = /\.{4,}\s*\S{0,12}\s*$/; // "Mission 1 ........ 12"
const CODE = /\s*[[{(]\s*[A-Za-z]{0,6}\d{1,4}(?:\.\d+)?[a-z]?\s*[\]})]\s*/g; // [SEC3] {M01} (A12)
const BULLET = /^\s*(?:[-*•·o>+]|\d{1,3}[.)]|[a-z][.)])\s+(.+)$/;
const CHECKED = /^\s*[-*] \[( |x)\]\s+(.+)$/i;
const MD_HEAD = /^\s*(#{1,6})\s+(.+?)\s*#*\s*$/;
const NUM_HEAD = /^\s*(?:\d{1,2}(?:\.\d{1,2}){0,2}\.?|[IVX]{1,5}\.)\s+([A-Za-z"'“].{2,70})$/; // "3.2 The Docks" / "IV. Act Four"
const NAMED_HEAD = /^\s*(chapter|act|part|mission|level|stage|world|area|zone|dungeon|episode|quest|section|appendix|boss)\b[\s:#.\-–—]*[\w'’"].{0,70}$/i;
const NOTE = /^\s*(note|tip|hint|psst)\s*[:\-–—]\s*(.+)$/i;
const WARN = /^\s*(missable|warning|important|caution|point of no return)\s*[:\-–—!]\s*(.+)$/i;
const SKIP_HEAD = /^(table of contents|contents|toc|version history|revision history|legal|copyright|credits|contact|thanks|special thanks|disclaimer|updates)$/i;

const clean = (s: string) =>
  s
    .replace(CODE, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s|:*=#~-]+|[\s|:*=#~-]+$/g, '')
    .trim();

const isCaps = (s: string) => {
  const letters = s.replace(/[^A-Za-z]/g, '');
  return letters.length >= 3 && letters === letters.toUpperCase() && s.length <= 70 && !/[.!?,;]$/.test(s.trim());
};
const titleCase = (s: string) => (isCaps(s) ? s.toLowerCase().replace(/(^|[\s\-–—:(/])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\b(Of|The|And|A|An|In|On|At|To|For)\b/g, (w, _1, i) => (i ? w.toLowerCase() : w)) : s);

/** Is this a heading line? Returns its level (1 = part/mission, 2 = sub-heading) and text. */
function heading(line: string, next: string | undefined, prevBlank: boolean): { level: 1 | 2; text: string; underline?: boolean } | null {
  const t = line.trim();
  if (!t || t.length > 80) return null;
  let m = t.match(MD_HEAD);
  if (m) return { level: m[1].length <= 2 ? 1 : 2, text: clean(m[2]) };
  // "Title" followed by ===== (level 1) or ----- (level 2)
  if (next && /^\s*={3,}\s*$/.test(next) && !RULE.test(t)) return { level: 1, text: clean(t), underline: true };
  if (next && /^\s*-{3,}\s*$/.test(next) && !RULE.test(t) && !BULLET.test(t)) return { level: 2, text: clean(t), underline: true };
  // **Bold line** on its own
  if ((m = t.match(/^\*\*(.{3,70})\*\*:?$/)) || (m = t.match(/^__(.{3,70})__:?$/))) return { level: 2, text: clean(m[1]) };
  if (!prevBlank) return null;
  if (NAMED_HEAD.test(t) && !/[.!?]$/.test(t)) return { level: /^\s*boss\b/i.test(t) ? 2 : 1, text: clean(t) };
  // "2.1 The Docks", "IV. Act Four" or "3. THE DOCKS" (a plain "1. Buy the map" is a list item)
  if ((m = t.match(NUM_HEAD)) && !/[.!?,]$/.test(t) && (/^\s*(\d+\.\d|[IVX]+\.)/.test(t) || isCaps(m[1]))) return { level: /^\s*\d+\.\d/.test(t) ? 2 : 1, text: clean(m[1]) };
  if (isCaps(t) && clean(t).length >= 3 && !/\[[A-Za-z]{0,6}\d{1,4}\]/.test(t)) return { level: 1, text: clean(t) };
  return null;
}

export function importGuide(raw: string): ImportResult {
  const src = String(raw || '')
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, '    ')
    .replace(/[   ]/g, ' ');
  const lines = src.split('\n');
  const out: string[] = [];
  let title = '';
  let para: string[] = [];
  let step: string | null = null; // a list item still collecting its wrapped lines
  let stepIndent = 0;
  let skipping = false; // inside a table of contents / legal / version-history section
  let parts = 0,
    steps = 0,
    boxes = 0;

  const flushPara = () => {
    if (para.length) out.push(para.join(' ').replace(/\s{2,}/g, ' ').trim(), '');
    para = [];
  };
  const flushStep = () => {
    if (step != null) {
      out.push(`- [ ] ${step.replace(/\s{2,}/g, ' ').trim()}`);
      steps++;
    }
    step = null;
  };
  const flush = () => {
    flushStep();
    flushPara();
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(/\s+$/, '');
    const t = line.trim();
    const prevBlank = i === 0 || !lines[i - 1].trim() || RULE.test(lines[i - 1]);
    if (!t) {
      flush();
      continue;
    }
    if (RULE.test(t)) {
      flush();
      continue;
    }
    // the guide's own title: the first real line, if it reads like one
    if (!title && !skipping && !out.length && !para.length && t.length <= 90 && !BULLET.test(t)) {
      const h = heading(line, lines[i + 1], true);
      if ((h || /walkthrough|guide|faq|100%|speedrun/i.test(t)) && !SKIP_HEAD.test(clean(h?.text || t).replace(/[^A-Za-z ]/g, '').trim())) {
        title = titleCase(clean(h?.text || t.replace(/^#+\s*/, '')));
        if (h?.underline) i++;
        continue;
      }
    }
    // table-of-contents style lines anywhere: "Mission 3 ............ M03"
    if (TOC_LEADER.test(t) && t.length < 90) continue;
    // the byline block under the title
    if (!parts && !steps && /^(version|v\d|by\s|written by|author|copyright|\(c\)|©|last updated|e-?mail)/i.test(t)) {
      if (/^\s*={3,}\s*$|^\s*-{3,}\s*$/.test(lines[i + 1] || '')) i++;
      continue;
    }
    const h = heading(line, lines[i + 1], prevBlank);
    if (h && h.text) {
      // a contents line like "2.1 The Docks      [WLK21]" (the real section comes later, under a rule)
      if (skipping && /\[[A-Za-z]{0,6}\d{1,4}[a-z]?\]\s*$/.test(t) && !h.underline && !RULE.test(lines[i + 1] || '')) continue;
      flush();
      if (h.underline) i++;
      if (SKIP_HEAD.test(h.text.replace(/[^A-Za-z ]/g, '').trim())) {
        skipping = true;
        continue;
      }
      skipping = false;
      const text = titleCase(h.text.replace(/^(\d{1,2}(\.\d{1,2})*\.?|[IVX]{1,5}\.)\s+/, ''));
      out.push(`${h.level === 1 ? '#' : '##'} ${text}`);
      if (h.level === 1) parts++;
      continue;
    }
    if (skipping) continue;

    let m: RegExpMatchArray | null;
    if ((m = t.match(WARN)) || (m = t.match(NOTE))) {
      flush();
      const kind = WARN.test(t) ? 'warn' : 'tip';
      // the box runs until a blank line, a list or a heading
      let text = m[2].trim();
      while (i + 1 < lines.length && lines[i + 1].trim() && !RULE.test(lines[i + 1]) && !BULLET.test(lines[i + 1]) && !heading(lines[i + 1], lines[i + 2], false)) text += ' ' + lines[++i].trim();
      out.push(`:::${kind}`, text, ':::', '');
      boxes++;
      continue;
    }
    if ((m = t.match(CHECKED)) || (m = line.match(BULLET))) {
      flush();
      const text = (m.length > 2 ? m[2] : m[1]).trim();
      step = text.replace(/^\[( |x)\]\s*/i, '');
      stepIndent = line.length - line.trimStart().length + 2;
      continue;
    }
    // a wrapped continuation of the list item above (indented under it)
    if (step != null && line.length - line.trimStart().length >= stepIndent - 1) {
      step += ' ' + t;
      continue;
    }
    flushStep();
    para.push(t);
  }
  flush();

  const body = out
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { title, body, parts, steps, boxes };
}
