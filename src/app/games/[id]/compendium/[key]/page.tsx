import { bothNames, breadcrumbs, shortGame } from '@/lib/seo';
import JsonLd from '@/components/JsonLd';
import BackToGuide from './BackToGuide';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, permanentRedirect, redirect } from 'next/navigation';
import { currentUser, supabaseServer } from '@/lib/supabase/server';
import { loadCompendium } from '@/lib/compendium';
import { cleanWhere } from '@/lib/entries';
import EntryPage from './EntryPage';

// Items whose web address was corrected (migration 20261209000200). Either spelling lands on the one
// that exists, so links work before and after the database change.
const RENAMED: Record<string, [string, string][]> = {
  'grand-theft-auto-vi': [
    ['duffel-bad', 'duffel-bag'],
    ['orcs-a-whole-different-animal', 'orca-a-whole-different-animal'],
    ['barsketball', 'basketball'],
    ['bermacht-apoc', 'ubermacht-apoc'],
  ],
};
const otherSpelling = (game: string, key: string): { key: string; fixed: boolean } | undefined =>
  (RENAMED[game] || []).flatMap(([a, b]) => (a === key ? [{ key: b, fixed: true }] : b === key ? [{ key: a, fixed: false }] : []))[0];

export async function generateMetadata(props: PageProps<'/games/[id]/compendium/[key]'>): Promise<Metadata> {
  const { id, key } = await props.params;
  const sb = await supabaseServer();
  const [{ data: g }, { data: e }] = await Promise.all([
    sb.from('games').select('name').eq('id', id).maybeSingle(),
    sb.from('compendium_entries').select('name,location,note').eq('game_id', id).eq('key', key).maybeSingle(),
  ]);
  if (!g || !e) return { title: 'Not found' };
  return {
    title: `${e.name} location in ${shortGame(g.name)}`,
    description: `Where to find ${e.name} in ${bothNames(g.name)}${cleanWhere(e.location) ? `: ${cleanWhere(e.location)}` : ''}.${e.note ? ' ' + e.note : ''}`.slice(0, 300),
    alternates: { canonical: `/games/${id}/compendium/${key}` },
  };
}

export default async function Page(props: PageProps<'/games/[id]/compendium/[key]'>) {
  const { id, key } = await props.params;
  const from = (await props.searchParams).from;
  const { sb, user } = await currentUser();
  const { data: game } = await sb.from('games').select('id,name').eq('id', id).maybeSingle();
  if (!game) notFound();
  const [comp, { data: gmap }] = await Promise.all([loadCompendium(sb, id, user?.id), sb.from('game_maps').select('*').eq('game_id', id).maybeSingle()]);
  const sec = comp.sections.find((s) => s.entries.some((e) => e.key === key));
  const entry = sec?.entries.find((e) => e.key === key);
  if (!sec || !entry) {
    const alt = otherSpelling(id, key);
    if (alt && comp.entries[alt.key]) {
      const to = `/games/${id}/compendium/${alt.key}${typeof from === 'string' ? `?from=${encodeURIComponent(from)}` : ''}`;
      // old typo → fixed address is for good; the other way only lasts until the database is updated
      if (alt.fixed) permanentRedirect(to);
      redirect(to);
    }
    notFound();
  }
  // opened from a guide: offer the way back (only a guide this reader can see)
  const fromId = typeof from === 'string' && /^[0-9a-f-]{36}$/i.test(from) ? from : null;
  const { data: back } = fromId ? await sb.from('guides').select('id,title').eq('id', fromId).maybeSingle() : { data: null };
  return (
    <>
      {back ? (
        <div className="wrap" style={{ paddingTop: 14 }}>
          <BackToGuide guideId={back.id} title={back.title} />
        </div>
      ) : null}
      <div className="wrap crumb" style={{ paddingTop: back ? 8 : 18 }}>
        <Link href={`/games/${game.id}`}>{game.name}</Link> / <Link href={`/games/${game.id}/compendium?section=${sec.id}`}>{sec.name}</Link>
        {entry.category ? ` / ${entry.category}` : ''}
      </div>
      <JsonLd
        data={[
          breadcrumbs([
            [game.name, `/games/${game.id}`],
            [sec.name, `/games/${game.id}/compendium?section=${sec.id}`],
            [entry.name, `/games/${game.id}/compendium/${entry.key}`],
          ]),
        ]}
      />
      <EntryPage
        game={game}
        data={comp}
        sectionId={sec.id}
        entryKey={key}
        userId={user?.id}
        gameMap={gmap ? { src: gmap.src, height: gmap.height, tiles: gmap.tiles ?? null, width: gmap.width ?? null, heightPx: gmap.height_px ?? null, maxZoom: gmap.max_zoom ?? null } : null}
      />
    </>
  );
}
