// Waymark guide markup → HTML.
// Everything the author writes is escaped first; only the markup below produces tags.
// The same renderer runs on the server (stats on save, compendium links) and in the browser (preview).

import type { EntryInfo, GuideDoc, Pin } from './types';
import type { GuideSetup } from './setup';
import { mediaUrl } from './media';

export const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const slug = (s: string) =>
  String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'x';

/** A compendium key: like slug, but "Übermacht" becomes "ubermacht" rather than losing its first letter.
 * (slug itself stays as it is: step ids are made from it, and readers' ticks are stored by those ids.) */
export const keySlug = (s: string) => slug(String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, ''));

export const TYPES = {
  complete: { label: '100%', c: '#ff5a1f' },
  story: { label: 'Story', c: '#2b6cb0' },
  lore: { label: 'Lore & canon', c: '#b7791f' },
  speedrun: { label: 'Speedrun', c: '#d53f8c' },
  collect: { label: 'Collectibles', c: '#0f8a8a' },
  boss: { label: 'Bosses', c: '#c53030' },
} as const;

export const CATS: Record<string, { label: string; c: string }> = {
  chest: { label: 'Chest', c: '#c27c0e' },
  collect: { label: 'Collectible', c: '#0f8a8a' },
  boss: { label: 'Boss', c: '#c53030' },
  lore: { label: 'Lore', c: '#7a5c3a' },
  npc: { label: 'Character', c: '#2b6cb0' },
  poi: { label: 'Point of interest', c: '#5b6b78' },
};

/** The map pin types of one guide: the writer's own (Guide setup), then any default type a pin still uses. */
export function pinCats(g: { pins?: Pin[]; setup?: GuideSetup | null }): Record<string, { label: string; c: string }> {
  const own = g.setup?.pins || [];
  if (!own.length) return CATS;
  const out: Record<string, { label: string; c: string }> = {};
  for (const p of own) out[p.key] = { label: p.label, c: p.color };
  for (const p of g.pins || []) if (!out[p.cat] && CATS[p.cat]) out[p.cat] = CATS[p.cat];
  return out;
}
export const pinCat = (g: { pins?: Pin[]; setup?: GuideSetup | null }, cat: string) => pinCats(g)[cat] || CATS[cat] || CATS.poi;

export const COMP_COLORS = ['#2f855a', '#b7791f', '#2b6cb0', '#c53030', '#0f8a8a', '#7a5c3a'];

const PINSVG =
  '<svg width="12" height="15" viewBox="-13 -38 26 39" aria-hidden="true"><path d="M0 0C-6-9-12-15-12-23a12 12 0 1 1 24 0C12-15 6-9 0 0Z" fill="currentColor"/><circle cy="-23" r="5" fill="#fff"/></svg>';
export const BOOKSM =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true"><path d="M4 4h6a3 3 0 013 3v13a2 2 0 00-2-2H4zM20 4h-6a3 3 0 00-3 3v13a2 2 0 012-2h7z"/></svg>';

const CALL: Record<string, string> = { canon: 'Canon', inferred: 'Inferred', theory: 'Theory', tip: 'Tip', warn: 'Missable' };

export type SplitRow = { name: string; pb: number | null };
export type RunCard = { fields: { k: string; v: string }[]; pb: number | null; video: string | null; board: string | null };
export type TrickLevel = 'easy' | 'medium' | 'hard' | 'frame';
export const TRICK_LEVELS: Record<TrickLevel, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard', frame: 'Frame-perfect' };
const url = (s: string) => (/^https:\/\/[^\s"'<>]+$/i.test(s.trim()) ? s.trim() : null);
const level = (s: string): TrickLevel | null => {
  const t = s.toLowerCase();
  return /frame/.test(t) ? 'frame' : /hard|difficult/.test(t) ? 'hard' : /med/.test(t) ? 'medium' : /easy|simple/.test(t) ? 'easy' : null;
};
export type Rendered = {
  html: string;
  toc: { id: string; lv: number; text: string }[];
  checks: string[];
  checkText: Record<string, string>;
  pinChecks: Record<string, string[]>;
  entryChecks: Record<string, string[]>;
  checkEntries: Record<string, string[]>;
  /** tags of each step, and every tag in the guide */
  checkTags: Record<string, string[]>;
  tags: string[];
  sec: Record<string, string[]>;
  splits: { title: string; rows: SplitRow[] }[];
  /** speedrun: the :::run card (category, platform, PB…), if the guide has one */
  run: RunCard | null;
  /** speedrun: every :::trick box, in order, with its difficulty and the mission it sits in */
  tricks: { id: string; name: string; level: TrickLevel | null; sec: string | null }[];
  /** every Missable box, in order, with the mission (level-1 heading) it sits in */
  missables: { id: string; text: string; sec: string | null }[];
  /** the :::key box: what each marker (😈, ❤️…) in the steps means; each one is also a step filter */
  legend: { mark: string; text: string; tag: string }[];
};

type OpenPart = { keys: string[]; start: number } | null;
type Ctx = Rendered & { g: GuideDoc; entries: Record<string, EntryInfo>; cur: string | null; ids: Record<string, 1>; open: { mission: OpenPart; chapter: OpenPart } };

const TAG_RE = /@(pin|entry)\([\w-]+\)|@tag\([^(),@\n]{1,30}\)/g;
/** a step tag, such as @tag(Ultimate Edition), for readers' route filters */
export const STEP_TAG = /@tag\(([^(),@\n]{1,30})\)/g;

const fold = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").toLowerCase();

/**
 * A step that starts with the name of the entry it links ("Taxi @entry(taxi)") would show the
 * name twice: once as text and once on the chip. The chip moves to the front and the repeated
 * name goes, keeping the rest ("Lethal by Design – In Jason’s House" → chip + "In Jason’s House").
 */
export function leadChip(text: string, ctx: Pick<Ctx, 'entries'>): string {
  const m = text.match(/@entry\(([\w-]+)\)/);
  const e = m ? ctx.entries[m[1]] : undefined;
  if (!m || !e || !e.name) return text;
  const lead = text.match(/^\s*/)![0].length;
  const name = e.name.trim();
  if (!name || fold(text.slice(lead, lead + name.length)) !== fold(name)) return text;
  const after = text.slice(lead + name.length);
  // the name must end at a word boundary: "Taxi" must not swallow "Taxis at the rank"
  if (after && /^[\p{L}\p{N}]/u.test(after)) return text;
  const rest = after.replace(m[0], '').replace(/^\s*[-–—:,.]?\s*/, '').replace(/\s{2,}/g, ' ').trim();
  return rest ? `${m[0]} ${rest}` : m[0];
}

function inl(raw: string, ctx: Ctx) {
  let s = esc(raw);
  s = s
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>')
    .replace(/\|\|(.+?)\|\|/g, '<span class="sp" tabindex="0" role="button" aria-label="Spoiler, select to reveal">$1</span>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  s = s.replace(/@entry\(([\w-]+)\)/g, (_m, id: string) => {
    const e = ctx.entries[id];
    return e
      ? `<button type="button" class="entchip" data-entry="${esc(id)}" style="--pc:${e.color}" title="Compendium: ${esc(e.sectionName)}">${BOOKSM}${esc(e.name)}${e.count ? `<small class="entnum">${esc(e.count)}</small>` : ''}${e.x != null && e.y != null ? `<i class="entpin" title="On the map">${PINSVG}</i>` : ''}</button>`
      : `<span class="pinchip miss">unknown entry ${esc(id)}</span>`;
  });
  s = s.replace(STEP_TAG, (_m, t: string) => `<span class="steptag">${t.trim()}</span>`);
  return s.replace(/@pin\(([\w-]+)\)/g, (_m, id: string) => {
    const p = (ctx.g.pins || []).find((p) => p.id === id);
    return p
      ? p.cat === 'step'
        ? `<button type="button" class="pinchip steppin" data-pin="${esc(id)}" style="--pc:#ff5a1f" title="Show on the map">${PINSVG}Map</button>`
        : `<button type="button" class="pinchip" data-pin="${esc(id)}" style="--pc:${pinCat(ctx.g, p.cat).c}">${PINSVG}${esc(p.label)}</button>`
      : '<span class="pinchip miss">missing pin</span>';
  });
}

/** "Chapter 1", "Act II", "Part 3: The Keys", "Episode 2"… */
export const isChapter = (t: string) => /^(chapter|act|part|episode|book)\s+([0-9]+|[ivxlc]+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i.test(t.trim());

/** Links a heading's @entry(...) to the last step under it, once that part ends. */
function closePart(ctx: Ctx, kind: 'mission' | 'chapter') {
  const p = ctx.open[kind];
  ctx.open[kind] = null;
  if (!p || !p.keys.length || ctx.checks.length <= p.start) return;
  const last = ctx.checks[ctx.checks.length - 1];
  for (const k of p.keys) {
    if (!(ctx.entryChecks[k] ||= []).includes(last)) ctx.entryChecks[k].push(last);
    if (!(ctx.checkEntries[last] ||= []).includes(k)) ctx.checkEntries[last].push(k);
  }
}

function uid(ctx: Ctx, base: string) {
  let id = base,
    n = 2;
  while (ctx.ids[id]) id = base + '-' + n++;
  ctx.ids[id] = 1;
  return id;
}

export function parseT(s?: string): number | null {
  if (!s) return null;
  const p = String(s).split(':').map(Number);
  if (p.some(isNaN)) return null;
  return p.reduce((a, v) => a * 60 + v, 0);
}
export function fmtT(s: number | null | undefined) {
  if (s == null) return '–';
  const h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60),
    r = s % 60,
    ss = r.toFixed(2).padStart(5, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
export const fmtD = (d: number) => (d < 0 ? '−' : '+') + (Math.abs(d) < 60 ? Math.abs(d).toFixed(2) : fmtT(Math.abs(d)));

/** Marker comparison ignores the emoji variation selector: ❤ and ❤️ are the same heart. */
const bare = (s: string) => s.replace(/[\uFE0E\uFE0F]/g, '');

/** :::key lines: "😈 Professional score for Jason or Lucia". The marker is the first word when it holds no letter or digit. */
export function parseKey(lines: string[]): { mark: string; text: string; tag: string }[] {
  const out: { mark: string; text: string; tag: string }[] = [];
  for (const l of lines) {
    const m = l.trim().match(/^(\S{1,8})\s+(?:[-–—:=]\s*)?(.+)$/u);
    if (!m || /[\p{L}\p{N}]/u.test(m[1]) || out.some((o) => bare(o.mark) === bare(m[1]))) continue;
    const text = m[2].trim().slice(0, 200);
    // the filter chip: the marker and the first word of its meaning ("😈 Professional")
    out.push({ mark: m[1], text, tag: `${m[1]} ${text.split(/\s+/)[0].replace(/[,.;:]$/, '')}`.slice(0, 30) });
    if (out.length >= 12) break;
  }
  return out;
}

function fx(type: string, arg: string, inner: string[], ctx: Ctx) {
  if (type === 'spoiler')
    return `<details class="spoil"><summary>${arg ? inl(arg, ctx) : 'Hidden section'}</summary><div>${block(inner, ctx, false)}</div></details>`;
  if (CALL[type]) {
    const cite = arg && arg.trim().toLowerCase() !== CALL[type].toLowerCase() ? `<cite>${inl(arg, ctx)}</cite>` : '';
    if (type === 'warn') {
      const id = uid(ctx, 'm-' + (ctx.missables.length + 1));
      const text = [arg && arg.trim().toLowerCase() !== 'missable' ? arg : '', ...inner].join(' ').replace(TAG_RE, '').replace(/[*|`]/g, '').replace(/\s+/g, ' ').trim();
      ctx.missables.push({ id, text, sec: ctx.cur });
      return `<aside class="call warn" id="${id}"><b>${CALL[type]}</b>${cite}${block(inner, ctx, false)}</aside>`;
    }
    return `<aside class="call ${type}"><b>${CALL[type]}</b>${cite}${block(inner, ctx, false)}</aside>`;
  }
  if (type === 'key') {
    const rows = parseKey(inner)
      .map((k) => `<div><dt>${esc(k.mark)}</dt><dd>${inl(k.text, ctx)}</dd></div>`)
      .join('');
    return `<aside class="call key"><b>${arg ? inl(arg, ctx) : 'Key'}</b><dl>${rows}</dl></aside>`;
  }
  if (type === 'run') {
    // one Key: value per line. PB: 1:23:45.67 | video link. Leaderboard: link. Anything else is shown as a field
    const card: RunCard = { fields: [], pb: null, video: null, board: null };
    for (const l of inner) {
      const m = l.match(/^\s*([\w %/.-]{1,24}?)\s*:\s*(.+)$/);
      if (!m) continue;
      const k = m[1].trim(), v = m[2].trim(), kl = k.toLowerCase();
      if (/^(leaderboard|board|src|speedrun\.com)$/.test(kl)) card.board = url(v);
      else if (/^(pb|personal best|best time|time)$/.test(kl)) {
        const [t, link] = v.split('|').map((x) => x.trim());
        card.pb = parseT(t);
        card.video = link ? url(link) : null;
      } else if (/^(video|vod|run video)$/.test(kl)) card.video = url(v);
      else card.fields.push({ k: k.slice(0, 24), v: v.slice(0, 80) });
    }
    if (!ctx.run) ctx.run = card;
    const items = card.fields.map((f) => `<div><dt>${esc(f.k)}</dt><dd>${inl(f.v, ctx)}</dd></div>`).join('');
    const pb = card.pb != null ? `<div class="runpb"><dt>Author’s best</dt><dd>${fmtT(card.pb)}${card.video ? ` <a href="${esc(card.video)}" target="_blank" rel="noopener nofollow">▶ Watch the run</a>` : ''}</dd></div>` : '';
    const board = card.board ? `<a class="btn sm" href="${esc(card.board)}" target="_blank" rel="noopener nofollow">🏁 Leaderboard</a>` : '';
    return `<aside class="runcard"><b class="runh">${arg ? inl(arg, ctx) : 'The run'}</b><dl>${items}${pb}</dl>${board}</aside>`;
  }
  if (type === 'trick') {
    // :::trick Name, then optional Difficulty: / Video: / Backup: lines, then how to do it
    let lv: TrickLevel | null = null, video: string | null = null;
    const backup: string[] = [], body: string[] = [];
    for (const l of inner) {
      const m = l.match(/^\s*(difficulty|level|video|vod|backup|fallback|if you miss it)\s*:\s*(.*)$/i);
      if (!m) body.push(l);
      else if (/^(difficulty|level)$/i.test(m[1])) lv = level(m[2]);
      else if (/^(video|vod)$/i.test(m[1])) video = url(m[2]);
      else backup.push(m[2]);
    }
    const name = (arg || 'Trick').replace(/[*|`]/g, '').trim();
    const id = uid(ctx, 't-' + slug(name));
    ctx.tricks.push({ id, name, level: lv, sec: ctx.cur });
    return `<aside class="trick" id="${id}"><div class="trickh"><b>⚡ ${inl(arg || 'Trick', ctx)}</b>${lv ? `<span class="tlv ${lv}">${TRICK_LEVELS[lv]}</span>` : ''}${video ? `<a href="${esc(video)}" target="_blank" rel="noopener nofollow">▶ Video</a>` : ''}</div>${block(body, ctx, false)}${backup.length ? `<div class="backup"><b>If you miss it</b>${block(backup, ctx, false)}</div>` : ''}</aside>`;
  }
  if (type === 'splits') {
    const rows = inner
      .map((l) => l.split('|').map((x) => x.trim()))
      .filter((r) => r[0])
      .map((r) => ({ name: r[0], pb: parseT(r[1]) }));
    ctx.splits.push({ title: arg || 'Splits', rows });
    return `<div class="splits" data-s="${ctx.splits.length - 1}"></div>`;
  }
  return block(inner, ctx, false);
}

function block(lines: string[], ctx: Ctx, top: boolean) {
  let out = '';
  let para: string[] = [];
  let list: { tag: string; cls: string; items: string[] } | null = null;
  const fP = () => {
    if (para.length) {
      out += `<p>${inl(para.join(' '), ctx)}</p>`;
      para = [];
    }
  };
  const fL = () => {
    if (list) {
      out += `<${list.tag}${list.cls ? ` class="${list.cls}"` : ''}>${list.items.join('')}</${list.tag}>`;
      list = null;
    }
  };
  const fl = () => {
    fP();
    fL();
  };
  const li = (tag: string, cls: string, h: string) => {
    if (!list || list.tag !== tag || list.cls !== cls) {
      fL();
      list = { tag, cls, items: [] };
    }
    list.items.push(h);
  };
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    let m: RegExpMatchArray | null;
    if (!t) {
      fl();
      continue;
    }
    if ((m = t.match(/^:::(\w+)\s*(.*)$/))) {
      fl();
      const inner: string[] = [];
      i++;
      while (i < lines.length && !/^:::\s*$/.test(lines[i].trim())) {
        inner.push(lines[i]);
        i++;
      }
      out += fx(m[1].toLowerCase(), m[2], inner, ctx);
      continue;
    }
    if ((m = t.match(/^(#{1,3})\s+(.+)$/))) {
      fl();
      const lv = m[1].length;
      // "# Gone Fishing @entry(t-trophy)": the trophy (or item) ticks with the mission's last step
      const keys = [...m[2].matchAll(/@entry\(([\w-]+)\)/g)].map((x) => x[1]);
      const text = m[2].replace(TAG_RE, '').replace(/\s+/g, ' ').trim() || m[2];
      const chap = top && lv === 1 && isChapter(text);
      const id = uid(ctx, 's-' + slug(text));
      if (top && lv === 1) {
        closePart(ctx, 'mission');
        if (chap) closePart(ctx, 'chapter');
        ctx.open[chap ? 'chapter' : 'mission'] = { keys, start: ctx.checks.length };
      }
      if (top && lv < 3) {
        // a chapter ("# Chapter 1") groups the missions after it: it is not a mission itself
        ctx.toc.push({ id, lv: chap ? 0 : lv, text });
        if (lv === 1) {
          ctx.cur = chap ? null : id;
          if (!chap) ctx.sec[id] = [];
        }
      }
      const chips = keys.map((k) => ctx.entries[k] ? `@entry(${k})` : '').filter(Boolean).join(' ');
      out += `<h${lv + 1} id="${id}"${chap ? ' class="chap"' : ''}>${inl(text, ctx)}${chips ? ` <span class="hentry" title="Ticks when you tick this part's last step">${inl(chips, ctx)}</span>` : ''}</h${lv + 1}>`;
      continue;
    }
    if ((m = t.match(/^!\[(.*?)\]\(img:([\w-]+)\)$/))) {
      fl();
      const src = (ctx.g.images || {})[m[2]];
      out += src
        ? `<figure><img src="${esc(mediaUrl(src))}" alt="${esc(m[1])}" loading="lazy">${m[1] ? `<figcaption>${inl(m[1], ctx)}</figcaption>` : ''}</figure>`
        : `<div class="empty">Image "${esc(m[2])}" is missing</div>`;
      continue;
    }
    // an empty step (a new one the writer hasn't filled in yet) shows nothing
    if (/^[-*] \[( |x)\]\s*$/i.test(t)) continue;
    if ((m = t.match(/^[-*] \[( |x)\]\s+(.+)$/i))) {
      fP();
      // "- [ ] ? text" is a step the author has not confirmed yet
      const unv = /^\?\s/.test(m[2]);
      const text = unv ? m[2].replace(/^\?\s+/, '') : m[2];
      const id = uid(ctx, 'c-' + slug(text.replace(TAG_RE, '')));
      // a step that is only a compendium link ("- [ ] @entry(taxi)") is named after the entry
      ctx.checkText[id] =
        text.replace(TAG_RE, '').replace(/[*|`]/g, '').trim() ||
        [...text.matchAll(/@entry\(([\w-]+)\)/g)].map((e) => ctx.entries[e[1]]?.name).filter(Boolean).join(', ');
      ctx.checks.push(id);
      if (ctx.cur) ctx.sec[ctx.cur].push(id);
      for (const pm of text.matchAll(/@pin\(([\w-]+)\)/g)) (ctx.pinChecks[pm[1]] ||= []).push(id);
      for (const tm of text.matchAll(STEP_TAG)) {
        const tg = tm[1].trim();
        (ctx.checkTags[id] ||= []).push(tg);
        if (!ctx.tags.includes(tg)) ctx.tags.push(tg);
      }
      const plain = bare(text);
      for (const k of ctx.legend) {
        if (!plain.includes(bare(k.mark))) continue;
        (ctx.checkTags[id] ||= []).push(k.tag);
        if (!ctx.tags.includes(k.tag)) ctx.tags.push(k.tag);
      }
      for (const em of text.matchAll(/@entry\(([\w-]+)\)/g)) {
        (ctx.entryChecks[em[1]] ||= []).push(id);
        (ctx.checkEntries[id] ||= []).push(em[1]);
      }
      const badge = unv ? '<span class="unv" title="The author has not confirmed this yet">Unverified</span> ' : '';
      li('ul', 'checks', `<li><label class="chk"><input type="checkbox" data-c="${id}" aria-label="Done"><span>${badge}${inl(leadChip(text, ctx), ctx)}</span></label></li>`);
      continue;
    }
    if ((m = t.match(/^[-*]\s+(.+)$/))) {
      fP();
      li('ul', '', `<li>${inl(m[1], ctx)}</li>`);
      continue;
    }
    if ((m = t.match(/^\d+[.)]\s+(.+)$/))) {
      fP();
      li('ol', '', `<li>${inl(m[1], ctx)}</li>`);
      continue;
    }
    if ((m = t.match(/^>\s?(.*)$/))) {
      fl();
      out += `<aside class="call tip"><b>Tip</b>${inl(m[1], ctx)}</aside>`;
      continue;
    }
    fL();
    para.push(t);
  }
  fl();
  return out;
}

export function render(g: GuideDoc, entries: Record<string, EntryInfo> = {}): Rendered {
  const ctx: Ctx = {
    g,
    entries,
    html: '',
    toc: [],
    checks: [],
    checkText: {},
    pinChecks: {},
    entryChecks: {},
    checkEntries: {},
    checkTags: {},
    tags: [],
    sec: {},
    splits: [],
    run: null,
    tricks: [],
    missables: [],
    legend: [],
    cur: null,
    ids: {},
    open: { mission: null, chapter: null },
  };
  const lines = String(g.body || '').split(/\r?\n/);
  // the key is read first, so steps above it are tagged too
  let bodyKey = false;
  for (let i = 0; i < lines.length; i++) {
    if (!/^:::\s*key\b/i.test(lines[i].trim())) continue;
    bodyKey = true;
    const inner: string[] = [];
    for (i++; i < lines.length && !/^:::\s*$/.test(lines[i].trim()); i++) inner.push(lines[i]);
    for (const k of parseKey(inner)) if (!ctx.legend.some((o) => bare(o.mark) === bare(k.mark))) ctx.legend.push(k);
  }
  // the writer's own markers (Guide setup) join the key; a guide without a key box shows them as one at the top
  const own = parseKey((g.setup?.markers || []).map((m) => `${m.mark} ${m.text}`));
  for (const k of own) if (!ctx.legend.some((o) => bare(o.mark) === bare(k.mark))) ctx.legend.push(k);
  ctx.html = block(lines, ctx, true);
  if (own.length && !bodyKey) ctx.html = fx('key', '', own.map((k) => `${k.mark} ${k.text}`), ctx) + ctx.html;
  closePart(ctx, 'mission');
  closePart(ctx, 'chapter');
  // key filters come first, in the key's order, then the author's own @tags
  const keyTags = ctx.legend.map((k) => k.tag).filter((t) => ctx.tags.includes(t));
  ctx.tags = [...keyTags, ...ctx.tags.filter((t) => !keyTags.includes(t))];
  const { html, toc, checks, checkText, pinChecks, entryChecks, checkEntries, checkTags, tags, sec, splits, run, tricks, missables, legend } = ctx;
  return { html, toc, checks, checkText, pinChecks, entryChecks, checkEntries, checkTags, tags, sec, splits, run, tricks, missables, legend };
}

/** Stats stored with a guide so lists never need the body. */
export function guideStats(g: GuideDoc) {
  const r = render(g);
  return {
    check_count: r.checks.length,
    section_count: r.toc.filter((t) => t.lv === 1).length,
    pin_count: (g.pins || []).length,
    has_splits: r.splits.length > 0,
  };
}

export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const fmtDate = (iso: string) => {
  const d = new Date(iso);
  return isNaN(+d) ? '' : `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};

/** Whether an ISO time is less than this many days ago. */
export const withinDays = (iso: string, days: number) => Date.now() - new Date(iso).getTime() < days * 864e5;
