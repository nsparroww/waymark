// A guide's own setup: the writer decides what their sections are called, which emoji markers and
// tags they use, which map pin types exist and which reader tools show. Nothing here is game-specific:
// every guide starts blank and the writer fills it in (Guide setup in the editor and in Play mode).

export type Marker = { mark: string; text: string };
export type PinType = { key: string; label: string; color: string };
/** reader tools a writer can switch off */
export const TOOLS = {
  map: 'Map',
  filter: 'Filter',
  upto: '“I’ve done up to…”',
  missables: 'Missables list',
  trophies: 'Trophies',
  compendium: 'Compendium',
  side: 'Progress side panel',
} as const;
export type Tool = keyof typeof TOOLS;

export type GuideSetup = {
  /** what one top-level section is called: Mission, Chapter, Level, Area… */
  part?: string;
  markers?: Marker[];
  tags?: string[];
  pins?: PinType[];
  /** tools the writer turned off */
  off?: Tool[];
};

export const PART_IDEAS = ['Section', 'Chapter', 'Mission', 'Level', 'Area', 'Quest', 'Stage', 'Day'];
export const EMOJI_IDEAS = ['⭐', '🔥', '💎', '💀', '🔒', '⏳', '💰', '❤️', '😈', '🎯', '🧩', '🗝️', '⚔️', '🏆', '📜', '🍀'];
export const PIN_COLORS = ['#ff5a1f', '#c27c0e', '#2f855a', '#0f8a8a', '#2b6cb0', '#7b5cd6', '#d53f8c', '#c53030', '#5b6b78'];

export const partName = (s?: GuideSetup | null) => (s?.part || '').trim() || 'Section';
/** "Missions", "Chapters", "Days", "Stories" */
export function partPlural(s?: GuideSetup | null) {
  const p = partName(s);
  if (/[^aeiou]y$/i.test(p)) return p.slice(0, -1) + 'ies';
  if (/(s|x|ch|sh)$/i.test(p)) return p + 'es';
  return p + 's';
}
export const toolOn = (s: GuideSetup | null | undefined, t: Tool) => !(s?.off || []).includes(t);

const str = (v: unknown, n: number) => String(v ?? '').replace(/[\n\r]/g, ' ').trim().slice(0, n);

/** Keeps a setup from the browser to what the database and the renderer accept. */
export function cleanSetup(raw: unknown): GuideSetup {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: GuideSetup = {};
  const part = str(s.part, 24).replace(/[^\p{L}\p{N} '’-]/gu, '');
  if (part) out.part = part;
  const markers: Marker[] = [];
  for (const m of Array.isArray(s.markers) ? s.markers : []) {
    const mark = str((m as Marker)?.mark, 8).replace(/\s/g, '');
    const text = str((m as Marker)?.text, 120);
    // a marker is a symbol, not a word: letters and digits would be read as text in the steps
    if (!mark || !text || /[\p{L}\p{N}]/u.test(mark) || markers.some((x) => x.mark === mark)) continue;
    markers.push({ mark, text });
    if (markers.length >= 12) break;
  }
  if (markers.length) out.markers = markers;
  const tags = [...new Set((Array.isArray(s.tags) ? s.tags : []).map((t) => str(t, 30).replace(/[(),@[\]]/g, '')).filter(Boolean))].slice(0, 30);
  if (tags.length) out.tags = tags;
  const pins: PinType[] = [];
  for (const p of Array.isArray(s.pins) ? s.pins : []) {
    const label = str((p as PinType)?.label, 30);
    const color = /^#[0-9a-f]{6}$/i.test(String((p as PinType)?.color)) ? String((p as PinType).color) : PIN_COLORS[pins.length % PIN_COLORS.length];
    let key = str((p as PinType)?.key, 16).replace(/[^a-z]/g, '');
    if (!label) continue;
    if (!key) key = 'c' + 'abcdefghijklmnopqrstuvwxyz'[pins.length % 26] + label.toLowerCase().replace(/[^a-z]/g, '').slice(0, 10);
    if (pins.some((x) => x.key === key)) continue;
    pins.push({ key, label, color });
    if (pins.length >= 16) break;
  }
  if (pins.length) out.pins = pins;
  const off = (Array.isArray(s.off) ? s.off : []).filter((t): t is Tool => typeof t === 'string' && t in TOOLS);
  if (off.length) out.off = [...new Set(off)];
  return out;
}
