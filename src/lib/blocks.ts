// Splits a guide body into blocks the author can edit one at a time in Play mode,
// and turns an edited block back into markup.

export type BlockKind = 'mission' | 'step' | 'warn' | 'tip' | 'photo' | 'text';
export type Block = { start: number; end: number; raw: string; kind: BlockKind };
export type Editable = { kind: BlockKind; text: string; unverified: boolean; done: boolean; entries: string[]; level: number; box: string; image: string; pins?: string[]; tags?: string[] };

export function splitBlocks(body: string): Block[] {
  const lines = body.split('\n');
  const out: Block[] = [];
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (!t) continue;
    if (/^:::\w+/.test(t)) {
      let j = i + 1;
      while (j < lines.length && lines[j].trim() !== ':::') j++;
      const end = Math.min(j + 1, lines.length);
      out.push({ start: i, end, raw: lines.slice(i, end).join('\n'), kind: 'warn' });
      i = end - 1;
      continue;
    }
    const kind: BlockKind = /^#{1,3}\s/.test(t) ? 'mission' : /^[-*] \[( |x)\]/i.test(t) ? 'step' : /^>/.test(t) ? 'tip' : /^!\[.*\]\(img:[\w-]+\)$/.test(t) ? 'photo' : 'text';
    out.push({ start: i, end: i + 1, raw: lines[i], kind });
  }
  return out;
}

const ENTRY = /\s*@entry\(([\w-]+)\)/g;
const PIN = /\s*@pin\(([\w-]+)\)/g;
const TAG = /\s*@tag\(([^(),@\n]{1,30})\)/g;
/** Step tags typed as "Ultimate Edition, PS5, 😈 Professional": anything but brackets, @ and line breaks. */
const clip30 = (t: string) => {
  let o = '';
  for (const ch of t) if ((o + ch).length <= 30) o += ch; else break;
  return o.trim();
};
export const cleanTags = (raw: string) => [...new Set(raw.split(',').map((t) => clip30(t.replace(/[()@\n]/g, '').replace(/\s+/g, ' ').trim())).filter(Boolean))].slice(0, 6);

export function toEditable(b: Block): Editable {
  const e: Editable = { kind: b.kind, text: b.raw.trim(), unverified: false, done: false, entries: [], level: 1, box: 'warn', image: '' };
  if (b.kind === 'mission') {
    const m = b.raw.trim().match(/^(#{1,3})\s+(.*)$/)!;
    e.level = m[1].length;
    e.text = m[2];
  } else if (b.kind === 'step') {
    const m = b.raw.trim().match(/^[-*] \[( |x)\]\s*(.*)$/i)!;
    e.done = m[1].toLowerCase() === 'x';
    let t = m[2];
    e.entries = [...t.matchAll(ENTRY)].map((x) => x[1]);
    e.pins = [...t.matchAll(PIN)].map((x) => x[1]);
    e.tags = [...t.matchAll(TAG)].map((x) => x[1].trim());
    t = t.replace(ENTRY, '').replace(PIN, '').replace(TAG, '').trim();
    if (t.startsWith('?')) {
      e.unverified = true;
      t = t.slice(1).trim();
    }
    e.text = t;
  } else if (b.kind === 'tip') e.text = b.raw.trim().replace(/^>\s?/, '');
  else if (b.kind === 'warn') {
    const lines = b.raw.split('\n');
    e.box = lines[0].trim().slice(3) || 'warn';
    e.text = lines.slice(1, lines[lines.length - 1].trim() === ':::' ? -1 : undefined).join('\n').trim();
  } else if (b.kind === 'photo') {
    const m = b.raw.trim().match(/^!\[(.*)\]\(img:([\w-]+)\)$/)!;
    e.text = m[1];
    e.image = m[2];
  }
  return e;
}

const oneLine = (t: string) => t.replace(/\s*\n\s*/g, ' ').trim();

export function fromEditable(e: Editable): string {
  if (e.kind === 'mission') return `${'#'.repeat(e.level)} ${oneLine(e.text)}`;
  if (e.kind === 'step') return `- [${e.done ? 'x' : ' '}] ${e.unverified ? '? ' : ''}${oneLine(e.text)}${e.entries.map((k) => ` @entry(${k})`).join('')}${(e.pins || []).map((k) => ` @pin(${k})`).join('')}${(e.tags || []).map((k) => ` @tag(${k})`).join('')}`;
  if (e.kind === 'tip') return `> ${oneLine(e.text)}`;
  if (e.kind === 'warn') return `:::${e.box}\n${e.text.trim()}\n:::`;
  if (e.kind === 'photo') return `![${oneLine(e.text).replace(/[\][()]/g, ' ')}](img:${e.image})`;
  return e.text.trim();
}

/** Replaces lines start..end with new text (empty text deletes them), tidying blank lines. */
export function replaceLines(body: string, start: number, end: number, text: string): string {
  const lines = body.split('\n');
  lines.splice(start, end - start, ...(text ? text.split('\n') : []));
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+/, '').replace(/\s*$/, '\n');
}

/** Swaps a block with its neighbour (dir -1 up, 1 down). */
export function moveBlock(body: string, blocks: Block[], i: number, dir: -1 | 1): string {
  const a = blocks[i],
    b = blocks[i + dir];
  if (!a || !b) return body;
  const [first, second] = dir < 0 ? [b, a] : [a, b];
  const lines = body.split('\n');
  const between = lines.slice(first.end, second.start);
  const merged = [...lines.slice(0, first.start), ...second.raw.split('\n'), ...between, ...first.raw.split('\n'), ...lines.slice(second.end)];
  return merged.join('\n').replace(/\s*$/, '\n');
}
