// "Check my guide": finds typos and common slips in a guide body and offers one-tap fixes.
// Pure functions; the spell checker is passed in so this file stays small and testable.
import { stripCount, type Totals } from './entries';

export type CheckEntry = { id: string; key: string; name: string; category: string; location: string; sectionId: string; x?: number | null; y?: number | null; image?: string | null; count?: string };
export type Speller = { correct: (w: string) => boolean; suggest: (w: string) => string[] };

export type BodyFix = { label: string; kind: 'body'; apply: (body: string) => string };
export type EntryPatch = { name?: string; location?: string; num?: number | null };
export type TotalSet = { sectionId: string; key: string; n: number };
export type EntryFix = { label: string; kind: 'entry'; id: string; patch: EntryPatch; totals?: TotalSet[] };
export type TotalFix = { label: string; kind: 'total'; sectionId: string; key: string; n: number };
/** several entries and totals in one tap */
export type ManyFix = { label: string; kind: 'many'; entries: { id: string; patch: EntryPatch }[]; totals: TotalSet[] };
export type Fix = BodyFix | EntryFix | TotalFix | ManyFix;

export type Group = 'spelling' | 'writing' | 'compendium' | 'structure' | 'extras';
export type Issue = {
  id: string;
  group: Group;
  msg: string;
  /** the text the issue is about, shown under the message */
  quote?: string;
  /** body line, 0-based, to open in the editor */
  line?: number;
  /** compendium entry the issue is about, to open in the entry editor */
  entry?: string;
  fixes: Fix[];
  /** a word the author can add to their own dictionary */
  word?: string;
};

export const GROUP_LABEL: Record<Group, string> = { spelling: 'Spelling', writing: 'Writing', compendium: 'Compendium', structure: 'Guide structure', extras: 'Nice to have' };

// game and guide words the English dictionary does not know
const GAME_WORDS =
  'playthrough walkthrough walkthroughs checkpoint checkpoints cutscene cutscenes minimap respawn respawns respawned gameplay collectible collectibles unlockable unlockables sidequest sidequests sidemission npc npcs hp xp dlc ok okay ai lvl config autosave autosaves savepoint fps hud ui grindable trophy trophies achievement achievements speedrun speedrunner loadout loadouts minigame minigames hitbox crafting craftable upgradeable stealthily kills headshot headshots lockpick lockpicks lockpicking fast-travel waypoint waypoints rebinding offroad offscreen missable missables unmissable collectable collectables sublevel playable replayable replayability skippable unskippable checklist backtrack backtracking spawn spawns spawned despawn despawns'.split(
    ' ',
  );

const lineText = (raw: string) =>
  raw
    .replace(/^\s*(#{1,3}\s+|[-*] \[[ x]\]\s*(\?\s*)?|>\s?)/i, '')
    .replace(/@entry\([\w-]+\)/g, ' ')
    .replace(/@(pin|tag)\([^)]*\)/g, ' ')
    .replace(/!\[[^\]]*\]\(img:[\w-]+\)/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/`[^`]*`/g, ' ');

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function onLine(i: number, fn: (l: string) => string): (body: string) => string {
  return (body) => {
    const ls = body.split('\n');
    if (i < ls.length) ls[i] = fn(ls[i]);
    return ls.join('\n');
  };
}

/** Replaces a whole word outside markup tags, on every line. */
function everywhere(word: string, by: string): (body: string) => string {
  const re = new RegExp(`(?<![\\w'’])${esc(word)}(?![\\w'’])`, 'g');
  return (body) => body.split('\n').map((l) => (/^\s*:::/.test(l) ? l : fixOutsideTags(l, re, by))).join('\n');
}

// common slips, so the right word comes first
const TYPOS: Record<string, string> = { teh: 'the', adn: 'and', hte: 'the', taht: 'that', waht: 'what', recieve: 'receive', recieved: 'received', untill: 'until', definately: 'definitely', seperate: 'separate', occured: 'occurred', wich: 'which', thier: 'their', becuase: 'because', enemey: 'enemy', goverment: 'government', truely: 'truly', begining: 'beginning', wierd: 'weird', freind: 'friend' };
const sorted = (w: string) => w.toLowerCase().split('').sort().join('');
/** Puts swapped-letter fixes (teh → the) and the closest words first. */
function rank(w: string, list: string[]): string[] {
  const s = sorted(w);
  return [...new Set(list)]
    .map((x, i) => ({ x, i, swap: sorted(x) === s ? 0 : 1, d: lev(w.toLowerCase(), x.toLowerCase()) }))
    .sort((a, b) => (a.i === 0 && TYPOS[w.toLowerCase()] ? -1 : b.i === 0 && TYPOS[w.toLowerCase()] ? 1 : a.swap - b.swap || a.d - b.d || a.i - b.i))
    .map((o) => o.x);
}

// WAiNK or tHe, but not NPCs or iPhone
const oddCaps = (w: string) => (/^[A-Z]{2,}[a-z]/.test(w) && !/^[A-Z]{2,}s$/.test(w)) || /[a-z][A-Z][a-z]*[A-Z]/.test(w);

function lev(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = t;
    }
  }
  return d[b.length];
}

type Rule = { re: RegExp; msg: string; to: string | ((m: string, ...g: string[]) => string); label: (m: string) => string };
const RULES: Rule[] = [
  { re: /(^|[\s("])i(?=['’][a-z]|[\s,.!?;:)]|$)/g, msg: '“i” on its own is written “I”.', to: (m, a) => a + 'I', label: () => 'Make it “I”' },
  { re: /\b(should|could|would|must|might)\s+of\b/gi, msg: 'It is “have”, not “of”.', to: (m, w) => w + ' have', label: (m) => `Change to “${m.replace(/\s+of$/i, ' have')}”` },
  { re: /\balot\b/gi, msg: '“alot” is two words.', to: (m) => (m[0] === 'A' ? 'A lot' : 'a lot'), label: () => 'Change to “a lot”' },
  { re: /\b(\w{2,})\s+\1\b/gi, msg: 'The same word twice.', to: (m, w) => w, label: (m) => `Remove the extra “${m.split(/\s+/)[1]}”` },
  { re: /([a-z]),(?=[A-Za-z])/g, msg: 'A space is missing after the comma.', to: (m, a) => a + ', ', label: () => 'Add the space' },
  { re: /(\S) {2,}(?=\S)/g, msg: 'Two spaces in a row.', to: (m, a) => a + ' ', label: () => 'Use one space' },
  { re: /\b(dont|doesnt|didnt|cant|wont|isnt|wasnt|arent|youre|theyre|thats|lets go)\b/gi, msg: 'An apostrophe is missing.', to: (m) => APOS[m.toLowerCase()] ? matchCase(m, APOS[m.toLowerCase()]) : m, label: (m) => `Change to “${APOS[m.toLowerCase()] ? matchCase(m, APOS[m.toLowerCase()]) : m}”` },
];
const APOS: Record<string, string> = { dont: "don't", doesnt: "doesn't", didnt: "didn't", cant: "can't", wont: "won't", isnt: "isn't", wasnt: "wasn't", arent: "aren't", youre: "you're", theyre: "they're", thats: "that's", 'lets go': "let's go" };
const matchCase = (src: string, to: string) => (src[0] === src[0].toUpperCase() ? to[0].toUpperCase() + to.slice(1) : to);

export type CheckInput = {
  body: string;
  entries: CheckEntry[];
  totals: Record<string, Totals>;
  sections: { id: string; name: string; mine?: boolean }[];
  hasMap: boolean;
  gameName: string;
  speller?: Speller | null;
  ignore: string[];
};

export function checkGuide({ body, entries, totals, sections, hasMap, gameName, speller, ignore }: CheckInput): Issue[] {
  const out: Issue[] = [];
  const lines = body.split('\n');
  const byKey = new Map(entries.map((e) => [e.key, e]));
  const ignored = new Set(ignore.map((w) => w.toLowerCase()));
  // proper names the guide already uses: compendium, categories, the game
  const known = new Set<string>(GAME_WORDS);
  for (const s of [gameName, ...entries.map((e) => e.name + ' ' + e.category), ...sections.map((s) => s.name)]) for (const w of s.toLowerCase().match(/[a-z']+/g) || []) known.add(w);

  // ---- spelling: one issue per word, fixed everywhere at once
  if (speller) {
    const seen = new Map<string, number[]>();
    lines.forEach((raw, i) => {
      if (/^\s*:::/.test(raw)) return;
      for (const m of lineText(raw).matchAll(/[A-Za-z][A-Za-z'’]*[A-Za-z]|[A-Za-z]/g)) {
        const w = m[0].replace(/’/g, "'");
        if (w.length < 3 || /^i'/.test(w)) continue; // i'll, i'm: the “I” rule covers them
        const lw = w.toLowerCase().replace(/'s$/, '');
        if (known.has(lw) || ignored.has(lw) || ignored.has(w.toLowerCase())) continue;
        const odd = oddCaps(w); // WAiNK, tHe
        if (!odd) {
          if (/^[A-Z]/.test(w)) continue; // names of places and people
          if (speller.correct(w) || speller.correct(w.replace(/'s$/, ''))) continue;
        }
        const list = seen.get(w) || [];
        list.push(i);
        seen.set(w, list);
      }
    });
    for (const [w, at] of seen) {
      const odd = oddCaps(w);
      let sugg = odd ? [w[0] + w.slice(1).toLowerCase(), w.toUpperCase()].filter((s) => s !== w) : rank(w, TYPOS[w.toLowerCase()] ? [matchCase(w, TYPOS[w.toLowerCase()]), ...speller.suggest(w)] : speller.suggest(w)).slice(0, 3);
      if (odd && speller.correct(w.toLowerCase())) sugg = [w[0].toUpperCase() + w.slice(1).toLowerCase(), w.toLowerCase()];
      out.push({
        id: 'sp:' + w,
        group: 'spelling',
        msg: odd ? `Odd capitals in “${w}”.` : `“${w}” may be misspelled.`,
        quote: lineText(lines[at[0]]).trim(),
        line: at[0],
        word: odd ? undefined : w,
        fixes: [...new Set(sugg)].map((s) => ({ kind: 'body' as const, label: at.length > 1 ? `${s} (all ${at.length})` : s, apply: everywhere(w, s) })),
      });
    }
  }

  // ---- writing rules, line by line
  lines.forEach((raw, i) => {
    const t = raw.trim();
    if (/^:::/.test(t)) return;
    if (/^!\[/.test(t)) return;
    const text = lineText(raw);
    for (const r of RULES) {
      r.re.lastIndex = 0;
      const m = r.re.exec(text);
      if (!m) continue;
      if (r.re.source.includes('\\1') && /^\d+$/.test(m[1])) continue;
      const to = r.to;
      out.push({
        id: `w:${i}:${r.msg}`,
        group: 'writing',
        msg: r.msg,
        quote: text.trim(),
        line: i,
        fixes: [{ kind: 'body', label: r.label(m[0].trim()), apply: onLine(i, (l) => fixOutsideTags(l, new RegExp(r.re.source, r.re.flags), to)) }],
      });
    }
    // a note written as a step to tick
    const step = t.match(/^[-*] \[[ x]\]\s*(\?\s*)?(.*)$/i);
    if (step && /^(note|tip|fyi|info|reminder|nb)\b[\s:.-]/i.test(step[2])) {
      out.push({
        id: 'note:' + i,
        group: 'writing',
        msg: 'This reads like a note, not something to do. Readers cannot “tick” a note.',
        quote: step[2],
        line: i,
        fixes: [{ kind: 'body', label: 'Make it a Tip', apply: onLine(i, () => '> ' + step[2].replace(/^(note|tip|fyi|info|reminder|nb)\b[\s:.-]*/i, '').replace(/@entry\([\w-]+\)/g, '').trim()) }],
      });
    }
    if (step && lineText(raw).trim().length > 240) {
      out.push({ id: 'long:' + i, group: 'writing', msg: 'A very long step. Split it into steps, or move the extra detail into a Tip.', quote: lineText(raw).trim().slice(0, 120) + '…', line: i, fixes: [] });
    }
    if (step && /^\?/.test(step[1] || '')) {
      out.push({
        id: 'unv:' + i,
        group: 'structure',
        msg: 'Marked “Not sure yet”.',
        quote: lineText(raw).trim(),
        line: i,
        fixes: [{ kind: 'body', label: 'I checked it, it is right', apply: onLine(i, (l) => l.replace(/^(\s*[-*] \[[ x]\]\s*)\?\s*/i, '$1')) }],
      });
    }
  });

  // ---- the same compendium item linked from two steps: both show the same number (Basketball 2/100)
  const firstLink = new Map<string, number>();
  lines.forEach((raw, i) => {
    if (!/^\s*[-*] \[/.test(raw)) return;
    for (const k of new Set([...raw.matchAll(/@entry\(([\w-]+)\)/g)].map((m) => m[1]))) {
      const at = firstLink.get(k);
      if (at == null) {
        firstLink.set(k, i);
        continue;
      }
      const e = byKey.get(k);
      if (!e) continue;
      out.push({
        id: `dup:${i}:${k}`,
        group: 'compendium',
        msg: `${e.name}${e.count ? ` (${e.count})` : ''} is also linked from an earlier step (“${lineText(lines[at]).trim().slice(0, 60)}”). If this is another one, unlink it here and add it to the compendium as a new entry.`,
        quote: lineText(raw).trim(),
        line: i,
        entry: e.key,
        fixes: [{ kind: 'body', label: 'Remove the link from this step', apply: onLine(i, (l) => l.replace(new RegExp(`\\s*@entry\\(${esc(k)}\\)`, 'g'), '')) }],
      });
    }
  });

  // ---- step text vs the entry it logs
  lines.forEach((raw, i) => {
    const keys = [...raw.matchAll(/@entry\(([\w-]+)\)/g)].map((m) => m[1]);
    if (!keys.length || !/^\s*[-*] \[/.test(raw)) return;
    const stepWords = lineText(raw).match(/[A-Za-z0-9']+/g) || [];
    for (const k of keys) {
      const e = byKey.get(k);
      if (!e) {
        out.push({ id: `gone:${i}:${k}`, group: 'compendium', msg: `This step links to a compendium entry that no longer exists (${k}).`, quote: lineText(raw).trim(), line: i, fixes: [{ kind: 'body', label: 'Remove the link', apply: onLine(i, (l) => l.replace(new RegExp(`\\s*@entry\\(${esc(k)}\\)`), '')) }] });
        continue;
      }
      const typedInStep = lineText(raw).match(/\s*[-–—:]?\s*[(\[]?#?\d+\s*\/\s*\d+[)\]]?/);
      if (e.count && typedInStep)
        out.push({ id: `stc:${i}:${k}`, group: 'compendium', msg: `The step has “${typedInStep[0].trim()}” typed in. Its compendium tag already shows ${e.count}.`, quote: lineText(raw).trim(), line: i, entry: e.key, fixes: [{ kind: 'body', label: `Remove “${typedInStep[0].trim()}”`, apply: onLine(i, (l) => fixOutsideTags(l, new RegExp(esc(typedInStep[0])), '')) }] });
      const nameWords = e.name.match(/[A-Za-z0-9']+/g) || [];
      const lower = stepWords.map((w) => w.toLowerCase());
      for (const nw of nameWords) {
        if (nw.length < 3 || /^\d+$/.test(nw) || lower.includes(nw.toLowerCase())) continue;
        const near = stepWords.find((sw) => sw.length >= 3 && !/^\d+$/.test(sw) && sw[0].toLowerCase() === nw[0].toLowerCase() && lev(sw.toLowerCase(), nw.toLowerCase()) === 1 && !nameWords.some((x) => x.toLowerCase() === sw.toLowerCase()));
        if (!near) continue;
        const stepOk = !speller || speller.correct(near) || known.has(near.toLowerCase());
        const nameOk = !speller || speller.correct(nw);
        const fixes: Fix[] = [
          { kind: 'entry', id: e.id, label: `Rename the entry to “${e.name.replace(new RegExp(`\\b${esc(nw)}\\b`), near)}”`, patch: { name: e.name.replace(new RegExp(`\\b${esc(nw)}\\b`), near) } },
          { kind: 'body', label: `Change the step to “${nw}”`, apply: onLine(i, (l) => fixOutsideTags(l, new RegExp(`\\b${esc(near)}\\b`), nw)) },
        ];
        if (!stepOk && nameOk) fixes.reverse();
        out.push({ id: `nm:${i}:${k}:${nw}`, group: 'compendium', msg: `The step says “${near}”, its compendium entry says “${nw}” (${e.name}).`, quote: lineText(raw).trim(), line: i, entry: e.key, fixes });
      }
    }
  });

  // ---- compendium entries
  const used = new Set([...body.matchAll(/@entry\(([\w-]+)\)/g)].map((m) => m[1]));
  const mine = entries.filter((e) => used.has(e.key));
  const typed = /\(?#?\s*\d+\s*(?:\/|of)\s*\d+\s*\)?/i;
  // counts typed in “Where” (3/53): move them to the counter
  const whereCount = (e: CheckEntry) => (e.location || '').match(/^\s*#?(\d+)\s*(?:\/|of)\s*(\d+)\s*(?:[-–—:,.]\s*(.*?))?\s*$/i);
  const restOf = (e: CheckEntry) => whereCount(e)?.[3]?.trim() || '';
  const totalsFor = (list: CheckEntry[]) => {
    const add: TotalSet[] = [];
    const bySec = new Map<string, CheckEntry[]>();
    for (const e of list) bySec.set(e.sectionId, [...(bySec.get(e.sectionId) || []), e]);
    for (const [sid, es] of bySec) {
      if (!sections.find((s) => s.id === sid)?.mine) continue;
      const t = totals[sid] || {};
      const withCount = entries.filter((x) => x.sectionId === sid && whereCount(x));
      const ns = new Set(withCount.map((x) => whereCount(x)![2]));
      const subsUsed = new Set(withCount.map((x) => x.category.trim()));
      const oneSub = subsUsed.size === 1 && [...subsUsed][0] !== '';
      for (const e of es) {
        const n = Number(whereCount(e)![2]),
          sub = e.category.trim();
        // one shared total in the category: count the whole category; otherwise by sub-category
        const key = ns.size === 1 && !oneSub ? '' : sub;
        if (ns.size > 1 && !sub) continue;
        if (t[key] || (key && t['']) || add.some((a) => a.sectionId === sid && a.key === key)) continue;
        add.push({ sectionId: sid, key, n });
      }
    }
    return add;
  };
  const counted = entries.filter((e) => whereCount(e));
  if (counted.length >= 2)
    out.push({
      id: 'where-all',
      group: 'compendium',
      msg: `${counted.length} compendium entries have their count typed in “Where” (like ${counted[0].location.trim()}). HundroRun can count for you: each one keeps its number, steps show it on their own, and “Where” is free for the place.`,
      fixes: [{ kind: 'many', label: `Move all ${counted.length} to the counter`, entries: counted.map((e) => ({ id: e.id, patch: { num: Number(whereCount(e)![1]), location: restOf(e) } })), totals: totalsFor(counted) }],
    });
  for (const e of mine) {
    const wc = whereCount(e);
    if (wc && counted.length >= 2) continue; // covered by “Move all”
    if (wc) {
      out.push({ id: 'loc:' + e.key, group: 'compendium', msg: `“Where” for ${e.name} says “${e.location.trim()}”, a count. Readers expect a place there.`, entry: e.key, fixes: [{ kind: 'entry', id: e.id, label: `Make it #${wc[1]} of ${wc[2]} on the counter`, patch: { num: Number(wc[1]), location: restOf(e) }, totals: totalsFor([e]) }] });
      continue;
    }
    if (/^\s*(start|starting|default|from the start)\s*$/i.test(e.location || '')) {
      out.push({ id: 'loc:' + e.key, group: 'compendium', msg: `“Where” for ${e.name} says “${e.location.trim()}”.`, entry: e.key, fixes: [{ kind: 'entry', id: e.id, label: 'Change to “You have it from the start”', patch: { location: 'You have it from the start' } }] });
      continue;
    }
    if (e.count && typed.test(e.name) && stripCount(e.name) !== e.name)
      out.push({ id: 'cnt:' + e.key, group: 'compendium', msg: `“${e.name}” has a number typed in, but HundroRun now counts it for you (${e.count}).`, entry: e.key, fixes: [{ kind: 'entry', id: e.id, label: `Rename to “${stripCount(e.name)}”`, patch: { name: stripCount(e.name) } }] });
    if (/^\s*(\d+|x\s*\d+|\d+\s*x|unlocked|n\/?a|-+|\?+)\s*$/i.test(e.location || ''))
      out.push({ id: 'loc:' + e.key, group: 'compendium', msg: `“Where” for ${e.name} says “${e.location}”. Readers expect a place there; put counts and status in the name or a detail.`, entry: e.key, fixes: [{ kind: 'entry', id: e.id, label: 'Clear “Where”', patch: { location: '' } }] });
  }
  // typed counts with a shared total: offer to count them instead
  const groups = new Map<string, { sectionId: string; sub: string; n: number; names: number }>();
  for (const e of entries) {
    const m = e.name.match(/(\d+)\s*(?:\/|of)\s*(\d+)/i);
    if (!m) continue;
    const t = totals[e.sectionId] || {};
    const sub = e.category.trim();
    if ((sub && t[sub]) || t['']) continue;
    const key = e.sectionId + '|' + sub + '|' + m[2];
    const g = groups.get(key) || { sectionId: e.sectionId, sub, n: Number(m[2]), names: 0 };
    g.names++;
    groups.set(key, g);
  }
  for (const g of groups.values()) {
    if (g.names < 2) continue;
    const sec = sections.find((s) => s.id === g.sectionId);
    if (!sec?.mine) continue;
    const what = g.sub || sec.name;
    out.push({ id: `tot:${g.sectionId}:${g.sub}`, group: 'compendium', msg: `${g.names} ${what} have “/${g.n}” typed in their names. Let HundroRun count them: every step then shows its number on its own.`, fixes: [{ kind: 'total', sectionId: g.sectionId, key: g.sub, n: g.n, label: `Count ${what}: ${g.n} in total` }] });
  }

  // ---- structure
  const blocks = lines.map((l, i) => ({ l: l.trim(), i })).filter((x) => x.l);
  blocks.forEach((b, j) => {
    if (!/^#{1,3}\s/.test(b.l)) return;
    const lv = b.l.match(/^#+/)![0].length;
    const next = blocks[j + 1];
    if (!next || (/^#{1,3}\s/.test(next.l) && next.l.match(/^#+/)![0].length <= lv))
      out.push({ id: 'empty:' + b.i, group: 'structure', msg: 'An empty mission: nothing is written under this heading yet.', quote: b.l.replace(/^#+\s*/, ''), line: b.i, fixes: [{ kind: 'body', label: 'Delete the heading', apply: onLine(b.i, () => '') }] });
  });
  const steps = (body.match(/^\s*[-*] \[[ x]\]/gim) || []).length;
  if (steps >= 20 && !/^:::warn/m.test(body)) out.push({ id: 'nomiss', group: 'structure', msg: `No Missable boxes in ${steps} steps. If anything can be lost for good, add one with the Missable button: readers get warned before it is gone.`, fixes: [] });

  // ---- extras: linked entries without a pin or a picture
  for (const e of mine) {
    const noPin = hasMap && (e.x == null || e.y == null),
      noPic = !e.image;
    if (noPin || noPic) out.push({ id: 'x:' + e.key, group: 'extras', msg: `${e.name}: ${[noPin ? 'no map pin' : '', noPic ? 'no picture' : ''].filter(Boolean).join(', ')}.`, entry: e.key, fixes: [] });
  }
  return out;
}

/** Applies a replacement to a line without touching @entry(...) and image tags. */
function fixOutsideTags(line: string, re: RegExp, to: string | ((m: string, ...g: string[]) => string)): string {
  return line
    .split(/(@entry\([\w-]+\)|!\[[^\]]*\]\(img:[\w-]+\)|https?:\/\/\S+)/)
    .map((part, k) => (k % 2 ? part : part.replace(re, to as (m: string, ...g: string[]) => string)))
    .join('');
}
