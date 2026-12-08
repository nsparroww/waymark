import { bothNames, breadcrumbs, shortGame } from '@/lib/seo';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import JsonLd from '@/components/JsonLd';
import { currentUser, supabaseServer } from '@/lib/supabase/server';
import { loadCompendium } from '@/lib/compendium';
import { sortTrophies, trophySection } from '@/lib/trophies';
import TrophyClient from './TrophyClient';

export async function generateMetadata(props: PageProps<'/games/[id]/trophies'>): Promise<Metadata> {
  const { id } = await props.params;
  const sb = await supabaseServer();
  const { data } = await sb.from('games').select('name').eq('id', id).maybeSingle();
  if (!data) return { title: 'Trophies' };
  return {
    title: `${shortGame(data.name)} trophy guide: all trophies & how to get them`,
    description: `Every trophy and achievement in ${bothNames(data.name)}, with the missable ones flagged, tips for each, and the walkthrough step where it unlocks. Tick them off as you play.`,
    alternates: { canonical: `/games/${id}/trophies` },
  };
}

export default async function TrophiesPage(props: PageProps<'/games/[id]/trophies'>) {
  const { id } = await props.params;
  const { sb, user } = await currentUser();
  const { data: game } = await sb.from('games').select('id,name').eq('id', id).maybeSingle();
  if (!game) notFound();
  const comp = await loadCompendium(sb, id, user?.id);
  const sec = trophySection(comp);
  const list = sec ? sortTrophies(sec.entries) : [];
  return (
    <>
      <JsonLd
        data={[
          breadcrumbs([
            [game.name, `/games/${game.id}`],
            ['Trophies', `/games/${game.id}/trophies`],
          ]),
        ]}
      />
      <TrophyClient
        game={game}
        section={sec ? { id: sec.id, mine: sec.mine, total: sec.totals[''] || 0 } : null}
        trophies={list}
        linked={Object.fromEntries(list.map((t) => [t.key, comp.linked[t.key] || []]))}
        collected={comp.collected.filter((k) => list.some((t) => t.key === k))}
        userId={user?.id}
        crumb={
          <div className="crumb">
            <Link href="/">Browse</Link> / <Link href={`/games/${game.id}`}>{game.name}</Link>
          </div>
        }
      />
    </>
  );
}
