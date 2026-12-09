import { cleanWhere } from './entries';
// Play-mode shorthand → Waymark markup.
//   # Mission 3 – Name        heading (kept)
//   - Drive to the marina     step (becomes a checkbox)
//   ! Missable thing          missable warning box
//   ? I think shops unlock    unverified step
//   C Name – where (photo 12) collectible: a compendium entry plus a linked step
// Anything else is kept as written.

export type NoteCollectible = { name: string; location: string; note: string; unverified: boolean };
export type ParsedNotes = { lines: (string | { collectible: NoteCollectible })[] };

const SPLIT = /\s+[–—-]\s+/;

/** Splits "Name – where it is (photo 12)" into its parts. */
export function parseCollectible(text: string, unverified = false): NoteCollectible {
  let t = text.trim();
  let note = '';
  const photo = t.match(/\s*\((photo|pic|img|screenshot)\s*#?\s*(\w+)\)\s*$/i);
  if (photo) {
    note = `Screenshot ${photo[2]}`;
    t = t.slice(0, photo.index).trim();
  }
  if (t.startsWith('?')) {
    unverified = true;
    t = t.slice(1).trim();
  }
  const parts = t.split(SPLIT);
  const name = parts.shift()!.trim().slice(0, 120);
  return { name, location: cleanWhere(parts.join(' – ')).slice(0, 200), note, unverified };
}

export function parseNotes(raw: string): ParsedNotes {
  const lines: ParsedNotes['lines'] = [];
  for (const line of String(raw).replace(/\r/g, '').split('\n')) {
    const t = line.trim();
    let m: RegExpMatchArray | null;
    if (!t) lines.push('');
    else if (/^#{1,3}\s/.test(t) || /^[-*] \[( |x)\]\s/i.test(t) || /^:::/.test(t) || /^!\[/.test(t)) lines.push(t);
    else if ((m = t.match(/^[Cc]\s+(.+)$/))) lines.push({ collectible: parseCollectible(m[1]) });
    else if ((m = t.match(/^!\s*(.+)$/))) lines.push(':::warn', m[1].replace(/^missable\s*[:–—-]?\s*/i, '') || m[1], ':::');
    else if ((m = t.match(/^\?\s*(.+)$/))) lines.push(`- [ ] ? ${m[1]}`);
    else if ((m = t.match(/^[-*]\s+(.+)$/))) lines.push(`- [ ] ${m[1]}`);
    else lines.push(t);
  }
  return { lines };
}

/** The step line that goes with a collectible. */
export const collectibleStep = (c: NoteCollectible, key: string) =>
  `- [ ] ${c.unverified ? '? ' : ''}${c.name}${c.location ? ' – ' + c.location : ''} @entry(${key})`;
