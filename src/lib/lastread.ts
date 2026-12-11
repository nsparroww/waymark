// "New since you last read": each visit keeps a fingerprint of every part of a guide in this browser.
// On the next visit, parts whose text changed (or that are new) are marked for the returning reader.

export type Snapshot = { at: string; v: number; h: Record<string, string> };
const KEY = (id: string) => `wm:read:${id}`;

/** A short, stable fingerprint of a piece of text (FNV-1a). */
function fp(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/**
 * Fingerprints of the guide's parts, keyed by the ids of its contents entries (headings # and ##
 * outside boxes, in the same order the renderer lists them). Null when the two don't line up.
 */
export function fingerprints(body: string, tocIds: string[]): Record<string, string> | null {
  const lines = body.split('\n');
  const parts: string[][] = [];
  let inBox = false;
  let cur: string[] | null = null;
  for (const line of lines) {
    const t = line.trim();
    if (inBox) {
      if (/^:::\s*$/.test(t)) inBox = false;
      cur?.push(line);
      continue;
    }
    if (/^:::\w/.test(t)) inBox = true;
    if (/^#{1,2}\s+\S/.test(t)) {
      cur = [line];
      parts.push(cur);
      continue;
    }
    cur?.push(line);
  }
  if (parts.length !== tocIds.length) return null;
  const out: Record<string, string> = {};
  // whitespace-only edits and ticked boxes in the source don't count as changes
  parts.forEach((p, i) => (out[tocIds[i]] = fp(p.join('\n').replace(/\[x\]/gi, '[ ]').replace(/\s+/g, ' ').trim())));
  return out;
}

export function lastRead(id: string): Snapshot | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY(id)) || 'null');
    return s && typeof s.at === 'string' && s.h ? s : null;
  } catch {
    return null;
  }
}

export function saveRead(id: string, s: Snapshot) {
  try {
    localStorage.setItem(KEY(id), JSON.stringify(s));
  } catch {}
}

/** Ids of parts that are new or changed since the snapshot, in guide order. */
export function changedSince(prev: Snapshot, now: Record<string, string>): string[] {
  return Object.keys(now).filter((k) => prev.h[k] !== now[k]);
}
