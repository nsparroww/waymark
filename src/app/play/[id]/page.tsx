import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/supabase/server';
import PlayClient from './PlayClient';
import { cleanTotals, entryFields } from '@/lib/entries';
import { canReview } from '@/lib/review';

export const metadata: Metadata = { title: 'Play mode' };

export default async function PlayPage(props: PageProps<'/play/[id]'>) {
  const { id } = await props.params;
  const { sb, user } = await currentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent('/play/' + id)}`);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { data: g } = await sb.from('guides').select('*').eq('id', id).maybeSingle();
  if (!g || g.author_id !== user.id) notFound();
  const [{ data: game }, { data: secs }, { data: ents }, { data: gmap }, paid] = await Promise.all([
    sb.from('games').select('id,name,art,cover_url').eq('id', g.game_id).single(),
    sb.from('compendium_sections').select('*').eq('game_id', g.game_id).order('position').order('created_at'),
    sb.from('compendium_entries').select('*').eq('game_id', g.game_id).order('created_at'),
    sb.from('game_maps').select('*').eq('game_id', g.game_id).maybeSingle(),
    canReview(sb, user.id),
  ]);
  return (
    <PlayClient
      userId={user.id}
      paid={paid}
      guide={{ id: g.id, title: g.title, body: g.body, images: g.images || {}, status: g.status, gameId: g.game_id, pins: g.pins || [], spoilerFree: !!g.spoiler_free, sessionLog: !!g.session_log, setup: g.setup || {} }}
      game={game!}
      sections={(secs || []).map((s) => ({ id: s.id, name: s.name, totals: cleanTotals(s.totals), mine: s.created_by === user.id }))}
      entries={(ents || []).map((e) => ({ id: e.id, key: e.key, name: e.name, category: e.category, location: e.location, note: e.note, sectionId: e.section_id, unverified: !!e.unverified, x: e.map_x ?? null, y: e.map_y ?? null, ...entryFields(e) }))}
      gameMap={gmap ? { src: gmap.src, height: gmap.height, tiles: gmap.tiles ?? null, width: gmap.width ?? null, heightPx: gmap.height_px ?? null, maxZoom: gmap.max_zoom ?? null, mine: gmap.created_by === user.id } : null}
    />
  );
}
