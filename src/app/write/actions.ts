'use server';
import { guidePath } from '@/lib/guide-url';
import { refreshCached } from '@/lib/viewer';
import { pingSearch } from '@/lib/indexnow';
import { revalidatePath } from 'next/cache';
import { currentUser } from '@/lib/supabase/server';
import { guideStats, slug } from '@/lib/format';
import { isType } from '@/lib/queries';
import type { GuideDoc, MapSpec, Pin } from '@/lib/types';
import { cleanSetup, type GuideSetup } from '@/lib/setup';

export type SaveInput = {
  editId?: string;
  game: string; // a game id, or '__new'
  newGame?: string;
  /** box art and year, when the game was found on Wikipedia */
  newGameCover?: string;
  newGameYear?: number;
  type: string;
  title: string;
  summary: string;
  body: string;
  pins: Pin[];
  images: Record<string, string>;
  map: MapSpec | null;
  setup?: GuideSetup | null;
};

const cleanPins = (pins: Pin[]): Pin[] =>
  (Array.isArray(pins) ? pins : []).slice(0, 500).map((p) => ({
    id: String(p.id).replace(/[^\w-]/g, '').slice(0, 24),
    x: Math.min(1, Math.max(0, Number(p.x) || 0)),
    y: Math.min(1, Math.max(0, Number(p.y) || 0)),
    cat: String(p.cat).replace(/[^a-z]/g, '').slice(0, 16) || 'poi',
    label: String(p.label || '').slice(0, 80),
    note: String(p.note || '').slice(0, 200),
  }));

export async function saveGuide(input: SaveInput): Promise<{ id?: string; error?: string }> {
  const { sb, user } = await currentUser();
  if (!user) return { error: 'Sign in to publish.' };
  const title = String(input.title || '').trim();
  if (title.length < 3) return { error: 'Add a title of at least 3 characters.' };
  if (!String(input.body || '').trim()) return { error: 'The guide is empty.' };
  if (!isType(input.type)) return { error: 'Pick a guide type.' };

  let gameId = String(input.game || '');
  if (!gameId) return { error: 'Choose the game first.' };
  if (gameId === '__new') {
    const name = String(input.newGame || '').trim().slice(0, 160);
    if (!name) return { error: 'Name the game.' };
    gameId = slug(name).slice(0, 80);
    const { data: exists } = await sb.from('games').select('id').eq('id', gameId).maybeSingle();
    if (!exists) {
      const cover = typeof input.newGameCover === 'string' && /^https:\/\/upload\.wikimedia\.org\/[\w%./()-]+$/.test(input.newGameCover) && input.newGameCover.length < 400 ? input.newGameCover : null;
      const year = Number(input.newGameYear);
      const { error } = await sb.from('games').insert({ id: gameId, name, cover_url: cover, release_year: year >= 1950 && year <= 2100 ? Math.round(year) : null });
      if (error) return { error: 'Could not add the game: ' + error.message };
    }
  }

  const images: Record<string, string> = {};
  for (const [k, v] of Object.entries(input.images || {})) if (/^[\w-]{1,40}$/.test(k) && typeof v === 'string' && v.length < 400) images[k] = v;
  let map: MapSpec | null = null;
  if (input.map?.kind === 'builtin') map = { kind: 'builtin', name: 'hollowmere', height: 640 };
  else if (input.map?.kind === 'image' && typeof input.map.src === 'string') map = { kind: 'image', src: input.map.src.slice(0, 400), height: Math.round(Math.min(4000, Math.max(100, Number(input.map.height) || 640))) };
  const pins = map ? cleanPins(input.pins) : [];
  const setup = cleanSetup(input.setup);
  const doc: GuideDoc = { id: input.editId || 'new', game_id: gameId, title, body: String(input.body), pins, images, map, setup };
  const row: Record<string, unknown> = { game_id: gameId, type: input.type, title, summary: String(input.summary || '').trim().slice(0, 400), body: doc.body, pins, images, map, setup, ...guideStats(doc) };
  // before the setup migration runs, save everything else rather than fail
  const noSetupCol = (e: { message: string } | null) => !!e && /setup/.test(e.message) && /column|schema/i.test(e.message);

  if (input.editId) {
    let { error } = await sb.from('guides').update(row).eq('id', input.editId).eq('author_id', user.id);
    refreshCached(input.editId);
    if (noSetupCol(error)) {
      delete row.setup;
      ({ error } = await sb.from('guides').update(row).eq('id', input.editId).eq('author_id', user.id));
    }
    if (error) return { error: error.message };
    revalidatePath(`/guides/${input.editId}`);
    pingSearch([guidePath({ id: input.editId, title: String(row.title) }), `/games/${gameId}`]);
    return { id: input.editId };
  }
  let { data, error } = await sb.from('guides').insert(row).select('id').single();
  if (noSetupCol(error)) {
    delete row.setup;
    ({ data, error } = await sb.from('guides').insert(row).select('id').single());
  }
  if (error || !data) return { error: error?.message || 'Could not save the guide.' };
  revalidatePath('/');
  revalidatePath('/cached');
  pingSearch([guidePath({ id: data.id, title: String(row.title) }), `/games/${gameId}`]);
  return { id: data.id };
}
