import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { currentUser } from '@/lib/supabase/server';
import { loadCompendium } from '@/lib/compendium';
import CompendiumClient from './CompendiumClient';

export const metadata: Metadata = { title: 'Compendium' };

export default async function CompendiumPage(props: PageProps<'/games/[id]/compendium'>) {
  const { id } = await props.params;
  const sp = await props.searchParams;
  const { sb, user } = await currentUser();
  const { data: game } = await sb.from('games').select('id,name').eq('id', id).maybeSingle();
  if (!game) notFound();
  const [comp, { data: gmap }] = await Promise.all([loadCompendium(sb, id, user?.id), sb.from('game_maps').select('*').eq('game_id', id).maybeSingle()]);
  const total = Object.keys(comp.entries).length,
    got = comp.collected.length,
    pc = total ? Math.round((got / total) * 100) : 0;
  return (
    <>
      <section className="ghead">
        <div className="wrap">
          <div className="crumb">
            <Link href="/">Browse</Link> / <Link href={`/games/${game.id}`}>{game.name}</Link>
          </div>
          <h1>{game.name} compendium</h1>
          <p className="mute" style={{ margin: 0, maxWidth: '66ch' }}>
            Entries fill in by themselves when you tick a linked step in any {game.name} guide. You can also tick them here, and anyone signed in can add categories and entries.
          </p>
          {user && total ? (
            <div className="prog">
              <div className="bar">
                <b style={{ width: `${pc}%` }} />
              </div>
              <span>
                {got} of {total} · {pc}%
              </span>
            </div>
          ) : null}
        </div>
      </section>
      <CompendiumClient gameMap={gmap ? { src: gmap.src, height: gmap.height, tiles: gmap.tiles ?? null, width: gmap.width ?? null, heightPx: gmap.height_px ?? null, maxZoom: gmap.max_zoom ?? null } : null} game={game} data={comp} userId={user?.id} initialSection={typeof sp.section === 'string' ? sp.section : undefined} />
    </>
  );
}
