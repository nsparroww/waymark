'use server';
import { guidePath } from '@/lib/guide-url';
import { refreshCached } from '@/lib/viewer';
import { cleanSetup, type GuideSetup } from '@/lib/setup';
// Play mode: a private draft guide that grows a few lines at a time while the author plays.
import { pingSearch } from '@/lib/indexnow';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import type { SupabaseClient } from '@supabase/supabase-js';
import { currentUser } from '@/lib/supabase/server';
import { guideStats, keySlug } from '@/lib/format';
import { isType } from '@/lib/queries';
import { collectibleStep, parseCollectible, parseNotes, type NoteCollectible } from '@/lib/shorthand';
import type { Detail, GuideDoc, Pin } from '@/lib/types';
import { cleanStepPins, isStepPin, pruneStepPins } from '@/lib/steppins';
import { entryFields } from '@/lib/entries';
import { replaceLines } from '@/lib/blocks';

export type NewEntry = { id: string; key: string; name: string; category: string; location: string; note: string; sectionId: string; unverified: boolean; x: number | null; y: number | null; image?: string | null; details?: Detail[]; num?: number | null };
export type PlayResult = { body?: string; images?: Record<string, string>; pins?: Pin[]; entries?: NewEntry[]; sections?: { id: string; name: string }[]; error?: string };

const STARTERS: Record<string, string> = {
  complete: '# Before you start\nWhat this guide covers, and anything missable.\n',
  story: '# Before you start\nHow long the story is and which choices matter.\n',
  collect: '# Before you start\nWhat there is to collect, and how many.\n',
  speedrun: '# Route overview\nCategory, version and the main tricks.\n',
  lore: '# How to read this guide\nEvery claim is labelled canon, inferred or theory.\n',
  boss: '# Before you start\nRecommended gear and level.\n',
};
const TITLES: Record<string, string> = { complete: '100% walkthrough', story: 'Story walkthrough', collect: 'Collectibles guide', speedrun: 'Speedrun route', lore: 'Lore guide', boss: 'Boss guide' };

/** Starts a draft for a game (or reopens the author's existing draft of that kind) and opens Play mode. */
export async function startPlaythrough(form: FormData) {
  const gameId = String(form.get('game') || '');
  const type = String(form.get('type') || 'complete');
  const { sb, user } = await currentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent('/games/' + gameId)}`);
  if (!isType(type)) throw new Error('Unknown guide type');
  const { data: game } = await sb.from('games').select('id,name').eq('id', gameId).maybeSingle();
  if (!game) throw new Error('Unknown game');
  // carry on with the guide already started for this game and type, published or not
  const { data: existing } = await sb
    .from('guides')
    .select('id')
    .eq('game_id', gameId)
    .eq('author_id', user.id)
    .in('status', ['draft', 'published'])
    .eq('type', type)
    .order('check_count', { ascending: false })
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (existing) redirect(`/play/${existing.id}`);
  const body = STARTERS[type];
  const doc: GuideDoc = { id: 'new', game_id: gameId, title: '', body, pins: [], images: {}, map: null };
  const { data, error } = await sb
    .from('guides')
    .insert({ game_id: gameId, type, title: `${game.name} ${TITLES[type]}`, summary: '', body, pins: [], images: {}, map: null, status: 'draft', ...guideStats(doc) })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  redirect(`/play/${data.id}`);
}

type Draft = {
  id: string;
  game_id: string;
  title: string;
  body: string;
  images: Record<string, string>;
  pins?: Pin[] | null;
  status: string;
  author_id?: string;
  check_count?: number;
  section_count?: number;
  session_log?: boolean;
};

async function myGuide(sb: SupabaseClient, userId: string, id: string): Promise<Draft | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  // '*' so the page keeps working whether or not the newest columns exist yet
  const { data } = await sb.from('guides').select('*').eq('id', id).maybeSingle();
  return data && data.author_id === userId ? (data as Draft) : null;
}

/**
 * Saves the body. `stepPins` (from Play mode) replace the guide's step pins; either way, step
 * pins no step points at any more are dropped. Pins made in the full editor are kept.
 */
async function saveBody(sb: SupabaseClient, g: Draft, body: string, images = g.images || {}, stepPins?: unknown) {
  if (body.length > 400_000) return 'This guide is very long. Split it into a second guide.';
  const old = (g.pins || []) as Pin[];
  const pins = pruneStepPins(stepPins === undefined ? old : [...old.filter((p) => !isStepPin(p)), ...cleanStepPins(stepPins)], body);
  const doc: GuideDoc = { id: g.id, game_id: g.game_id, title: g.title, body, pins, images, map: null };
  const changed = JSON.stringify(pins) !== JSON.stringify(old);
  const stats = guideStats(doc);
  const { error } = await sb.from('guides').update({ body, images, ...(changed ? { pins } : {}), ...stats }).eq('id', g.id);
  refreshCached(g.id, g.game_id);
  g.pins = pins;
  if (!error && g.status === 'published') pingSearch([guidePath(g), `/games/${g.game_id}`]);
  if (!error && g.session_log) {
    const added = Object.keys(images).filter((k) => !(k in (g.images || {}))).length;
    await logSession(sb, g, stats, added).catch(() => {});
  }
  return error?.message;
}

const SESSION_GAP = 45 * 60_000;

/** Adds this save to the author's current play session, or starts a new one after a 45-minute break. */
async function logSession(sb: SupabaseClient, g: Draft, stats: { check_count: number; section_count: number }, images: number) {
  const now = new Date();
  const { data: cur } = await sb
    .from('guide_sessions')
    .select('id,images')
    .eq('guide_id', g.id)
    .gt('last_at', new Date(+now - SESSION_GAP).toISOString())
    .order('last_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (cur) {
    await sb
      .from('guide_sessions')
      .update({ last_at: now.toISOString(), checks_end: stats.check_count, sections_end: stats.section_count, images: cur.images + images })
      .eq('id', cur.id);
  } else {
    await sb.from('guide_sessions').insert({
      guide_id: g.id,
      started_at: now.toISOString(),
      last_at: now.toISOString(),
      checks_start: g.check_count ?? stats.check_count,
      checks_end: stats.check_count,
      sections_start: g.section_count ?? stats.section_count,
      sections_end: stats.section_count,
      images,
    });
  }
}

const joinBody = (body: string, add: string) => {
  const b = body.replace(/\s+$/, '');
  return (b ? b + '\n' : '') + add.replace(/\s+$/, '') + '\n';
};

/** Where Play mode puts new lines: before body line `line` of the body the author was looking at
 *  (`expect`), or at the end when there is no `at` or the line is past the end. */
export type InsertAt = { line: number; expect: string } | null;
const STALE = 'The guide changed in another tab, so it was reloaded. Try again.';
const norm = (t: string) => String(t || '').replace(/\s+$/, '');
/** The guide is still the one the author was looking at (always true when adding at the end). */
const fresh = (g: Draft, at?: InsertAt) => !at || norm(g.body) === norm(String(at.expect));
const putLines = (body: string, add: string, at?: InsertAt) => {
  const line = Math.floor(Number(at?.line));
  if (!at || !Number.isFinite(line) || line >= body.split('\n').length) return joinBody(body, add);
  return replaceLines(body, Math.max(0, line), Math.max(0, line), add.replace(/\s+$/, ''));
};

/** Appends ready-made markup lines (a step, a heading, a warning…), or inserts them at `at`. */
export async function appendLines(id: string, text: string, stepPins?: Pin[], at?: InsertAt): Promise<PlayResult> {
  const { sb, user } = await currentUser();
  if (!user) return { error: 'Your session ended. Sign in again.' };
  const g = await myGuide(sb, user.id, id);
  if (!g) return { error: 'Draft not found.' };
  const add = String(text || '').slice(0, 20_000);
  if (!add.trim()) return { error: 'Nothing to add.' };
  if (!fresh(g, at)) return { error: STALE, body: g.body, pins: g.pins || [] };
  const body = putLines(g.body, add, at);
  const err = await saveBody(sb, g, body, undefined, stepPins);
  return err ? { error: err } : { body, pins: g.pins || [] };
}

/** Saves an edited body (a step changed, deleted or moved), if nobody changed the guide in between. */
export async function editBody(id: string, expect: string, next: string, stepPins?: Pin[]): Promise<PlayResult> {
  const { sb, user } = await currentUser();
  if (!user) return { error: 'Your session ended. Sign in again.' };
  const g = await myGuide(sb, user.id, id);
  if (!g) return { error: 'Draft not found.' };
  if (norm(g.body) !== norm(expect)) return { error: STALE, body: g.body, pins: g.pins || [] };
  const body = norm(next) + '\n';
  const err = await saveBody(sb, g, body, undefined, stepPins);
  return err ? { error: err } : { body, pins: g.pins || [] };
}

/** Puts an uploaded screenshot into the guide after line `at` (null: at the end). `expect` is the body the
 *  line number refers to, so a guide changed elsewhere is not edited in the wrong place. */
export async function placeImage(id: string, expect: string, key: string, path: string, caption: string, at: number | null): Promise<PlayResult> {
  const { sb, user } = await currentUser();
  if (!user) return { error: 'Your session ended. Sign in again.' };
  const g = await myGuide(sb, user.id, id);
  if (!g) return { error: 'Draft not found.' };
  if (!/^[\w-]{1,40}$/.test(key) || !path.startsWith(user.id + '/') || path.length > 200) return { error: 'Bad image.' };
  if (norm(g.body) !== norm(expect)) return { error: STALE, body: g.body };
  const cap = String(caption || '').replace(/[\][()\n]/g, ' ').trim().slice(0, 140);
  const line = `![${cap}](img:${key})`;
  const n = g.body.split('\n').length;
  const body = at == null || at >= n ? joinBody(g.body, line) : replaceLines(g.body, Math.max(0, at), Math.max(0, at), line);
  const images = { ...(g.images || {}), [key]: path };
  const err = await saveBody(sb, g, body, images);
  return err ? { error: err } : { body, images };
}

/** Removes the last thing added, if the guide still ends with it, and the compendium entry that came with it. */
export async function undoLast(id: string, text: string, entryKeys: string[] = [], imageKey?: string): Promise<PlayResult> {
  const { sb, user } = await currentUser();
  if (!user) return { error: 'Your session ended. Sign in again.' };
  const g = await myGuide(sb, user.id, id);
  if (!g) return { error: 'Draft not found.' };
  const tail = String(text).replace(/\s+$/, '');
  const cur = g.body.replace(/\s+$/, '');
  if (!tail || !cur.endsWith(tail)) return { error: 'The guide changed since then, so undo is not possible. Edit it in the full editor.' };
  const body = cur.slice(0, cur.length - tail.length).replace(/\s+$/, '') + '\n';
  const images = { ...(g.images || {}) };
  if (imageKey) delete images[imageKey];
  const err = await saveBody(sb, g, body, images);
  if (err) return { error: err };
  for (const k of entryKeys) await sb.from('compendium_entries').delete().eq('game_id', g.game_id).eq('key', k).eq('created_by', user.id);
  return { body, images, pins: g.pins || [] };
}

async function sectionFor(sb: SupabaseClient, gameId: string, section: string): Promise<{ id: string; name: string; created: boolean } | string> {
  if (/^[0-9a-f-]{36}$/i.test(section)) {
    const { data } = await sb.from('compendium_sections').select('id,name').eq('id', section).eq('game_id', gameId).maybeSingle();
    return data ? { ...data, created: false } : 'That compendium section no longer exists.';
  }
  const name = section.trim().slice(0, 80);
  if (!name) return 'Pick or name a compendium section.';
  const { data: same } = await sb.from('compendium_sections').select('id,name').eq('game_id', gameId).ilike('name', name).limit(1).maybeSingle();
  if (same) return { ...same, created: false };
  const { count } = await sb.from('compendium_sections').select('id', { count: 'exact', head: true }).eq('game_id', gameId);
  const { data, error } = await sb.from('compendium_sections').insert({ game_id: gameId, name, position: count || 0 }).select('id,name').single();
  return error ? error.message : { ...data, created: true };
}

/** Keys of the compendium entries a guide body links. Adding an item with the same name as one of these
 *  makes a new entry: it is another of a repeatable collectible (a second basketball), not the same one. */
const linkedKeys = (body: string) => new Set([...String(body || '').matchAll(/@entry\(([\w-]+)\)/g)].map((m) => m[1]));

/** Creates entries, reusing an existing one with the same name in the same section instead of duplicating it.
 *  An entry in `fresh` is never reused: a new one with the same name is made instead (the guide already links
 *  that one, so this is another of a repeatable collectible, such as a second basketball court).
 *  Returns one entry per item (in order) and the keys that were newly created (only those may be undone). */
async function addEntries(sb: SupabaseClient, gameId: string, sectionId: string, items: NoteCollectible[], spot?: { x: number; y: number } | null, subcategory = '', fresh?: Set<string>) {
  const { data: taken } = await sb.from('compendium_entries').select('*').eq('game_id', gameId);
  const used = new Set((taken || []).map((r) => r.key));
  const same = new Map<string, Record<string, unknown>[]>();
  for (const r of (taken || []).filter((r) => r.section_id === sectionId)) {
    const n = String(r.name).trim().toLowerCase();
    same.set(n, [...(same.get(n) || []), r]);
  }
  const toEntry = (e: Record<string, unknown>): NewEntry => ({ id: e.id as string, key: e.key as string, name: e.name as string, category: e.category as string, location: e.location as string, note: e.note as string, sectionId: e.section_id as string, unverified: !!e.unverified, x: (e.map_x as number | null) ?? null, y: (e.map_y as number | null) ?? null, ...entryFields(e) });
  const plan: ({ reuse: NewEntry } | { row: Record<string, unknown> })[] = [];
  const pending = new Map<string, Record<string, unknown>>();
  for (const c of items) {
    const n = c.name.trim().toLowerCase();
    const hits = same.get(n) || [];
    // this guide already links one with this name: this is another of them (a second basketball)
    const repeat = hits.some((h) => fresh?.has(h.key as string));
    if (hits.length && !repeat) {
      plan.push({ reuse: toEntry(hits[0]) });
      continue;
    }
    // the same name twice in one paste is the same item, unless this guide already counts repeats of it
    if (pending.has(n) && !repeat) {
      plan.push({ row: pending.get(n)! });
      continue;
    }
    const base = keySlug(c.name).slice(0, 56) || 'entry';
    let key = base;
    for (let k = 2; used.has(key); k++) key = `${base}-${k}`;
    used.add(key);
    const row = { section_id: sectionId, game_id: gameId, key, name: c.name, category: subcategory, location: c.location, note: c.note, unverified: c.unverified, ...(spot ? { map_x: spot.x, map_y: spot.y } : {}) };
    pending.set(pending.has(n) ? `${n}\u0000${key}` : n, row);
    plan.push({ row });
  }
  const rows = [...pending.values()];
  const created = new Map<string, NewEntry>();
  if (rows.length) {
    // one millisecond apart, so items pasted together keep their order for the collectible counter
    const t0 = Date.now();
    rows.forEach((r, i) => (r.created_at = new Date(t0 + i).toISOString()));
    const { data, error } = await sb.from('compendium_entries').insert(rows).select('*');
    if (error) return { error: error.message };
    for (const e of data || []) created.set(e.key, toEntry(e));
  }
  const entries = plan.map((p) => ('reuse' in p ? p.reuse : created.get(p.row.key as string)!));
  return { entries, createdKeys: [...created.keys()], newEntries: [...created.values()] };
}

/** Adds a compendium entry and the guide step that collects it (at the end, or at `at`). */
export async function addCollectible(id: string, input: { section: string; name: string; subcategory?: string; location: string; note: string; unverified: boolean; x?: number | null; y?: number | null }, at?: InsertAt): Promise<PlayResult & { added?: string; keys?: string[]; reused?: boolean }> {
  const { sb, user } = await currentUser();
  if (!user) return { error: 'Your session ended. Sign in again.' };
  const g = await myGuide(sb, user.id, id);
  if (!g) return { error: 'Draft not found.' };
  // checked before the entry is made, so a stale insert leaves nothing behind
  if (!fresh(g, at)) return { error: STALE, body: g.body, pins: g.pins || [] };
  const c: NoteCollectible = { ...parseCollectible(String(input.name || ''), !!input.unverified), location: String(input.location || '').trim().slice(0, 200), note: String(input.note || '').trim().slice(0, 300) };
  if (!c.name) return { error: 'Name the collectible.' };
  const sec = await sectionFor(sb, g.game_id, String(input.section || ''));
  if (typeof sec === 'string') return { error: sec };
  const spot = cleanSpot(input.x, input.y);
  const r = await addEntries(sb, g.game_id, sec.id, [c], spot, String(input.subcategory || '').trim().slice(0, 60), linkedKeys(g.body));
  if (r.error) return { error: r.error };
  // an existing entry with no position yet takes the new spot
  if (spot && !r.createdKeys!.length && r.entries![0].x == null) {
    const { data: ok } = await sb.rpc('place_compendium_entry', { p_entry: r.entries![0].id, p_x: spot.x, p_y: spot.y });
    if (ok) r.newEntries = [{ ...r.entries![0], x: spot.x, y: spot.y }];
  }
  const added = collectibleStep({ ...c, name: r.entries![0].name }, r.entries![0].key);
  const body = putLines(g.body, added, at);
  const err = await saveBody(sb, g, body);
  if (err) return { error: err };
  revalidatePath(`/games/${g.game_id}/compendium`);
  return { body, added, keys: r.createdKeys, entries: r.newEntries, reused: !r.createdKeys!.length, sections: sec.created ? [{ id: sec.id, name: sec.name }] : [] };
}

/** Creates (or reuses, same name in the same category) a compendium entry without touching the guide:
 *  the step editor links it to the step being edited. */
export async function createEntry(id: string, input: { section: string; name: string; subcategory?: string; location?: string; unverified?: boolean }): Promise<{ entry?: NewEntry; reused?: boolean; sections?: { id: string; name: string }[]; error?: string }> {
  const { sb, user } = await currentUser();
  if (!user) return { error: 'Your session ended. Sign in again.' };
  const g = await myGuide(sb, user.id, id);
  if (!g) return { error: 'Draft not found.' };
  const c: NoteCollectible = { name: String(input.name || '').trim().slice(0, 120), location: String(input.location || '').trim().slice(0, 200), note: '', unverified: !!input.unverified };
  if (!c.name) return { error: 'Name the compendium entry.' };
  const sec = await sectionFor(sb, g.game_id, String(input.section || ''));
  if (typeof sec === 'string') return { error: sec };
  // "make a new one" in the step editor: an entry this guide already links is another spot, not the same one
  const r = await addEntries(sb, g.game_id, sec.id, [c], null, String(input.subcategory || '').trim().slice(0, 60), linkedKeys(g.body));
  if (r.error) return { error: r.error };
  revalidatePath(`/games/${g.game_id}/compendium`);
  return { entry: r.entries![0], reused: !r.createdKeys!.length, sections: sec.created ? [{ id: sec.id, name: sec.name }] : [] };
}

/** Adds an uploaded screenshot to the guide. */
export async function addImage(id: string, key: string, path: string, caption: string): Promise<PlayResult & { added?: string }> {
  const { sb, user } = await currentUser();
  if (!user) return { error: 'Your session ended. Sign in again.' };
  const g = await myGuide(sb, user.id, id);
  if (!g) return { error: 'Draft not found.' };
  if (!/^[\w-]{1,40}$/.test(key) || !path.startsWith(user.id + '/') || path.length > 200) return { error: 'Bad image.' };
  const cap = String(caption || '').replace(/[\][()\n]/g, ' ').trim().slice(0, 140);
  const added = `![${cap}](img:${key})`;
  const images = { ...(g.images || {}), [key]: path };
  const body = joinBody(g.body, added);
  const err = await saveBody(sb, g, body, images);
  return err ? { error: err } : { body, images, added };
}

/** Converts pasted shorthand notes and appends (or inserts) them; collectibles go into the chosen section. */
export async function pasteNotes(id: string, notes: string, section: string, at?: InsertAt): Promise<PlayResult & { added?: string; keys?: string[] }> {
  const { sb, user } = await currentUser();
  if (!user) return { error: 'Your session ended. Sign in again.' };
  const g = await myGuide(sb, user.id, id);
  if (!g) return { error: 'Draft not found.' };
  if (!fresh(g, at)) return { error: STALE, body: g.body, pins: g.pins || [] };
  const parsed = parseNotes(String(notes || '').slice(0, 60_000));
  const items = parsed.lines.filter((l): l is { collectible: NoteCollectible } => typeof l !== 'string' && !!l.collectible.name).map((l) => l.collectible);
  let entries: NewEntry[] = [];
  let createdKeys: string[] = [];
  let newEntries: NewEntry[] = [];
  let sections: { id: string; name: string }[] = [];
  if (items.length) {
    const sec = await sectionFor(sb, g.game_id, String(section || 'Collectibles'));
    if (typeof sec === 'string') return { error: sec };
    const r = await addEntries(sb, g.game_id, sec.id, items, null, '', linkedKeys(g.body));
    if (r.error) return { error: r.error };
    entries = r.entries!;
    createdKeys = r.createdKeys!;
    newEntries = r.newEntries!;
    if (sec.created) sections = [{ id: sec.id, name: sec.name }];
  }
  let i = 0;
  const added = parsed.lines
    .map((l) => (typeof l === 'string' ? l : l.collectible.name ? collectibleStep(l.collectible, entries[i++].key) : ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!added) return { error: 'Nothing to add.' };
  const body = putLines(g.body, added, at);
  const err = await saveBody(sb, g, body);
  if (err) return { error: err };
  if (items.length) revalidatePath(`/games/${g.game_id}/compendium`);
  return { body, added, keys: createdKeys, entries: newEntries, sections };
}

export async function renameDraft(id: string, title: string): Promise<PlayResult> {
  const { sb, user } = await currentUser();
  if (!user) return { error: 'Your session ended. Sign in again.' };
  const t = String(title || '').trim().slice(0, 160);
  if (t.length < 3) return { error: 'Use at least 3 characters.' };
  const { error } = await sb.from('guides').update({ title: t }).eq('id', id).eq('author_id', user.id);
  refreshCached(id);
  return error ? { error: error.message } : {};
}

/** Publishing makes the guide public; it starts at version 1 whatever happened while drafting. */
export async function publishDraft(id: string): Promise<PlayResult> {
  const { sb, user } = await currentUser();
  if (!user) return { error: 'Your session ended. Sign in again.' };
  const g = await myGuide(sb, user.id, id);
  if (!g) return { error: 'Draft not found.' };
  if (g.status !== 'draft') return { error: 'This guide is already published.' };
  const { error } = await sb.from('guides').update({ status: 'published', version: 1 }).eq('id', id);
  refreshCached(id);
  if (error) return { error: error.message };
  revalidatePath('/');
  revalidatePath('/cached');
  revalidatePath(`/games/${g.game_id}`);
  revalidatePath(`/games/${g.game_id}/compendium`);
  pingSearch([guidePath({ id, title: g.title }), `/games/${g.game_id}`]);
  return {};
}

/** Deletes one of your guides for good, with its photos. Compendium entries stay: they belong to the game. */
export async function deleteGuide(id: string): Promise<{ error?: string; gameId?: string }> {
  const { sb, user } = await currentUser();
  if (!user) return { error: 'Your session ended. Sign in again.' };
  const g = await myGuide(sb, user.id, id);
  if (!g) return { error: 'Guide not found.' };
  const { error, count } = await sb.from('guides').delete({ count: 'exact' }).eq('id', id);
  refreshCached(id);
  if (error) return { error: error.message };
  if (!count) return { error: 'Only the author can delete this guide.' };
  // photos only this guide used (a compendium entry may share one picked from the inbox)
  const paths = Object.values(g.images || {}).filter((p) => p.startsWith(user.id + '/'));
  if (paths.length) {
    const { data: used } = await sb.from('compendium_entries').select('image').in('image', paths);
    const keep = new Set((used || []).map((r) => r.image));
    const gone = paths.filter((p) => !keep.has(p));
    if (gone.length) await sb.storage.from('guide-media').remove(gone);
  }
  revalidatePath('/');
  revalidatePath('/cached');
  revalidatePath(`/games/${g.game_id}`);
  return { gameId: g.game_id };
}

/** Takes a published guide back to a private draft. */
export async function unpublishGuide(id: string): Promise<PlayResult> {
  const { sb, user } = await currentUser();
  if (!user) return { error: 'Your session ended. Sign in again.' };
  const g = await myGuide(sb, user.id, id);
  if (!g) return { error: 'Guide not found.' };
  if (g.status !== 'published') return {};
  const { error } = await sb.from('guides').update({ status: 'draft' }).eq('id', id);
  refreshCached(id);
  if (error) return { error: error.message };
  revalidatePath('/');
  revalidatePath('/cached');
  revalidatePath(`/games/${g.game_id}`);
  revalidatePath(`/guides/${id}`);
  return {};
}

const cleanSpot = (x: unknown, y: unknown) => {
  const nx = Number(x),
    ny = Number(y);
  return x == null || y == null || !isFinite(nx) || !isFinite(ny) ? null : { x: Math.min(1, Math.max(0, nx)), y: Math.min(1, Math.max(0, ny)) };
};

export type MapInfo = { src: string; height: number; tiles: string | null; width: number | null; heightPx: number | null; maxZoom: number | null };

/** Gives a game its shared map (an image the user just uploaded, optionally cut into tiles), or replaces the one they uploaded before. */
export async function setGameMap(
  gameId: string,
  path: string,
  w: number,
  h: number,
  tiled?: { tiles: string; maxZoom: number } | null,
): Promise<{ map?: MapInfo; error?: string }> {
  const { sb, user } = await currentUser();
  if (!user) return { error: 'Your session ended. Sign in again.' };
  const own = (p: string) => p.startsWith(user.id + '/') && p.length <= 200 && !p.includes('..');
  if (!own(path) || !(w > 0 && h > 0)) return { error: 'Bad image.' };
  if (tiled && (!own(tiled.tiles) || !(tiled.maxZoom >= 0 && tiled.maxZoom <= 9))) return { error: 'Bad map tiles.' };
  const height = Math.round(Math.min(4000, Math.max(100, (1000 * h) / w)));
  const { data: cur } = await sb.from('game_maps').select('created_by').eq('game_id', gameId).maybeSingle();
  const row = {
    game_id: gameId,
    src: path,
    height,
    tiles: tiled?.tiles ?? null,
    width: tiled ? Math.round(w) : null,
    height_px: tiled ? Math.round(h) : null,
    max_zoom: tiled?.maxZoom ?? null,
    created_by: cur ? cur.created_by : user.id,
    updated_at: new Date().toISOString(),
  };
  const { error } = cur ? await sb.from('game_maps').update(row).eq('game_id', gameId).select('game_id').single() : await sb.from('game_maps').insert(row);
  if (error) return { error: cur ? 'Someone else set this map. Ask them or an admin to change it.' : error.message };
  revalidatePath(`/games/${gameId}/compendium`);
  revalidatePath(`/games/${gameId}/map`);
  return { map: { src: path, height, tiles: row.tiles, width: row.width, heightPx: row.height_px, maxZoom: row.max_zoom } };
}

/** Puts a compendium entry on the map (anyone, while it has no position), or moves / clears it (its author only). */
export async function placeEntry(gameId: string, key: string, x: number | null, y: number | null): Promise<{ entry?: NewEntry; error?: string }> {
  const { sb, user } = await currentUser();
  if (!user) return { error: 'Your session ended. Sign in again.' };
  const spot = cleanSpot(x, y);
  const { data: cur } = await sb.from('compendium_entries').select('id').eq('game_id', gameId).eq('key', key).maybeSingle();
  if (!cur) return { error: 'That entry no longer exists.' };
  const { data: ok, error } = await sb.rpc('place_compendium_entry', { p_entry: cur.id, p_x: spot?.x ?? null, p_y: spot?.y ?? null });
  if (error) return { error: error.message };
  if (!ok) return { error: 'This entry is already on the map. Only the person who added it can move it.' };
  const { data: e } = await sb.from('compendium_entries').select('*').eq('id', cur.id).single();
  revalidatePath(`/games/${gameId}/compendium`);
  return { entry: { id: e.id, key: e.key, name: e.name, category: e.category, location: e.location, note: e.note, sectionId: e.section_id, unverified: !!e.unverified, x: e.map_x, y: e.map_y } };
}

export type GuideOptions = { spoiler_free?: boolean; session_log?: boolean };

/** Turns an author option on or off for one of your guides. */
export async function setGuideOptions(id: string, opts: GuideOptions): Promise<{ error?: string }> {
  const { sb, user } = await currentUser();
  if (!user) return { error: 'Your session ended. Sign in again.' };
  const g = await myGuide(sb, user.id, id);
  if (!g) return { error: 'Guide not found.' };
  const patch: GuideOptions = {};
  if (typeof opts.spoiler_free === 'boolean') patch.spoiler_free = opts.spoiler_free;
  if (typeof opts.session_log === 'boolean') patch.session_log = opts.session_log;
  if (!Object.keys(patch).length) return {};
  const { error } = await sb.from('guides').update(patch).eq('id', id);
  refreshCached(id);
  if (error) return { error: /column/.test(error.message) ? 'This needs the latest database update (file 1400).' : error.message };
  revalidatePath(`/guides/${id}`);
  return {};
}

/** The writer's own Guide setup: section name, markers, tags, pin types and reader tools. */
export async function saveSetup(id: string, raw: GuideSetup): Promise<{ error?: string }> {
  const { sb, user } = await currentUser();
  if (!user) return { error: 'Your session ended. Sign in again.' };
  const g = await myGuide(sb, user.id, id);
  if (!g) return { error: 'Guide not found.' };
  const { error } = await sb.from('guides').update({ setup: cleanSetup(raw) }).eq('id', id);
  refreshCached(id);
  if (error) return { error: /setup/.test(error.message) ? 'This needs the latest database update (file 20261209000400_guide_setup.sql).' : error.message };
  revalidatePath(`/guides/${id}`);
  return {};
}

export type Session = { id: string; started_at: string; last_at: string; steps: number; missions: number; images: number; items: number };

/** Your play sessions for a guide, newest first, with the compendium items you added during each. */
export async function sessionLog(id: string): Promise<{ sessions?: Session[]; error?: string }> {
  const { sb, user } = await currentUser();
  if (!user) return { error: 'Your session ended. Sign in again.' };
  const g = await myGuide(sb, user.id, id);
  if (!g) return { error: 'Guide not found.' };
  const { data, error } = await sb.from('guide_sessions').select('*').eq('guide_id', id).order('started_at', { ascending: false }).limit(500);
  if (error) return { error: 'This needs the latest database update (file 1400).' };
  const rows = data || [];
  const items: { created_at: string }[] = [];
  if (rows.length) {
    // items are saved a moment before the step that links them, so look a little before each session
    const from = new Date(+new Date(rows[rows.length - 1].started_at) - 120_000).toISOString();
    const { data: ents } = await sb.from('compendium_entries').select('created_at').eq('game_id', g.game_id).eq('created_by', user.id).gte('created_at', from).limit(5000);
    items.push(...(ents || []));
  }
  const sessions = rows.map((s) => {
    const a = +new Date(s.started_at) - 120_000,
      b = +new Date(s.last_at) + 1000;
    return {
      id: s.id,
      started_at: s.started_at,
      last_at: s.last_at,
      steps: s.checks_end - s.checks_start,
      missions: s.sections_end - s.sections_start,
      images: s.images,
      items: items.filter((e) => {
        const t = +new Date(e.created_at);
        return t >= a && t <= b;
      }).length,
    };
  });
  return { sessions };
}

/** Removes one session from your log (for example one you did not play). */
export async function deleteSession(guideId: string, sessionId: string): Promise<{ error?: string }> {
  const { sb, user } = await currentUser();
  if (!user) return { error: 'Your session ended. Sign in again.' };
  const { error } = await sb.from('guide_sessions').delete().eq('id', sessionId).eq('guide_id', guideId).eq('user_id', user.id);
  return error ? { error: error.message } : {};
}
