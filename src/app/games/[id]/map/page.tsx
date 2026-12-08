import { itemsOnly } from '@/lib/trophies';
import { bothNames, shortGame } from '@/lib/seo';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { currentUser, supabaseServer } from '@/lib/supabase/server';
import { loadCompendium } from '@/lib/compendium';
import MapPage from './MapPage';

export async function generateMetadata(props: PageProps<'/games/[id]/map'>): Promise<Metadata> {
  const { id } = await props.params;
  const sb = await supabaseServer();
  const { data } = await sb.from('games').select('name').eq('id', id).maybeSingle();
  if (!data) return { title: 'Map' };
  return {
    title: `${shortGame(data.name)} interactive map: collectibles & locations`,
    description: `Interactive map of ${bothNames(data.name)} with every collectible and location players have pinned. Tick off what you have found.`,
    alternates: { canonical: `/games/${id}/map` },
  };
}

export default async function GameMapPage(props: PageProps<'/games/[id]/map'>) {
  const { id } = await props.params;
  const sp = await props.searchParams;
  const { sb, user } = await currentUser();
  const { data: game } = await sb.from('games').select('id,name').eq('id', id).maybeSingle();
  if (!game) notFound();
  const [{ data: gmap }, comp] = await Promise.all([sb.from('game_maps').select('*').eq('game_id', id).maybeSingle(), loadCompendium(sb, id, user?.id).then(itemsOnly)]);
  if (!gmap)
    return (
      <div className="wrap" style={{ paddingBlock: 40 }}>
        <div className="crumb">
          <Link href={`/games/${game.id}`}>{game.name}</Link> / Map
        </div>
        <h1 style={{ margin: '8px 0 12px' }}>{game.name} map</h1>
        <div className="empty">
          No map yet. Anyone signed in can add one from Play mode: <Link href={`/games/${game.id}`}>start a playthrough</Link>, then tap Map.
        </div>
      </div>
    );
  return (
    <MapPage
      game={game}
      map={{ src: gmap.src, height: gmap.height, tiles: gmap.tiles ?? null, width: gmap.width ?? null, heightPx: gmap.height_px ?? null, maxZoom: gmap.max_zoom ?? null }}
      data={comp}
      signedIn={!!user}
      initialSection={typeof sp.section === 'string' ? sp.section : undefined}
      initialFocus={typeof sp.pin === 'string' ? sp.pin : undefined}
    />
  );
}
