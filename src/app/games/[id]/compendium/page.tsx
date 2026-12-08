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
  const comp = await loadCompendium(sb, id, user?.id);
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
            Entries fill in by themselves when you tick a linked step in any {game.name} guide. You can also tick them here, and anyone signed in can add sections and entries.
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
      <CompendiumClient game={game} data={comp} signedIn={!!user} initialSection={typeof sp.section === 'string' ? sp.section : undefined} />
    </>
  );
}
