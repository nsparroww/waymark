import { itemsOnly } from '@/lib/trophies';
import { cleanTotals } from '@/lib/entries';
import { bothNames, breadcrumbs, shortGame } from '@/lib/seo';
import JsonLd from '@/components/JsonLd';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { currentUser, supabaseServer } from '@/lib/supabase/server';
import { loadCompendium } from '@/lib/compendium';
import ChecklistClient from './ChecklistClient';

const str = (v: string | string[] | undefined) => (typeof v === 'string' ? v : '');

export async function generateMetadata(props: PageProps<'/games/[id]/checklist'>): Promise<Metadata> {
  const { id } = await props.params;
  const sp = await props.searchParams;
  const sb = await supabaseServer();
  const [{ data: g }, { data: s }] = await Promise.all([
    sb.from('games').select('name').eq('id', id).maybeSingle(),
    str(sp.section) ? sb.from('compendium_sections').select('*').eq('id', str(sp.section)).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const what = str(sp.sub) || s?.name;
  // "all 53 Guns" when the author set a total
  const totals = cleanTotals(s?.totals);
  const n = s ? (str(sp.sub) ? totals[str(sp.sub)] : totals['']) : undefined;
  if (!g) return { title: 'Checklist' };
  // each list is its own page in the sitemap: point Google at the clean address of this one
  const sub = s && str(sp.sub) ? str(sp.sub) : '';
  const canonical = s && s.game_id === id ? `/games/${id}/checklist?section=${s.id}${sub ? `&sub=${encodeURIComponent(sub)}` : ''}` : `/games/${id}/checklist`;
  return {
    alternates: { canonical },
    title: what ? `${shortGame(g.name)}: all ${n ? n + ' ' : ''}${what} locations` : `${shortGame(g.name)} collectibles checklists`,
    description: what
      ? `All ${n ? n + ' ' : ''}${what} in ${bothNames(g.name)}, numbered, with where to find each one and a map. Tick them off as you go.`
      : `Printable checklists for every collectible in ${bothNames(g.name)}, with locations.`,
  };
}

export default async function ChecklistPage(props: PageProps<'/games/[id]/checklist'>) {
  const { id } = await props.params;
  const sp = await props.searchParams;
  const { sb, user } = await currentUser();
  const { data: game } = await sb.from('games').select('id,name').eq('id', id).maybeSingle();
  if (!game) notFound();
  const [comp, { data: gmap }] = await Promise.all([loadCompendium(sb, id, user?.id).then(itemsOnly), sb.from('game_maps').select('game_id').eq('game_id', id).maybeSingle()]);
  const sec = comp.sections.find((s) => s.id === str(sp.section));

  if (!sec)
    return (
      <div className="wrap" style={{ paddingBlock: 24 }}>
        <JsonLd data={[breadcrumbs([[game.name, `/games/${game.id}`], ['Checklists', `/games/${game.id}/checklist`]])]} />
        <div className="crumb">
          <Link href={`/games/${game.id}`}>{game.name}</Link> / Checklists
        </div>
        <h1 style={{ margin: '8px 0 6px' }}>{game.name} checklists</h1>
        <p className="mute" style={{ marginTop: 0 }}>
          One list per category or sub-category, with ticks, numbers and map links. Print one for a second screen or paper.
        </p>
        {comp.sections.length ? (
          <div className="cklinks">
            {comp.sections.map((s) => {
              const subs = [...new Set(s.entries.map((e) => e.category.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
              const got = (list: typeof s.entries) => list.filter((e) => comp.collected.includes(e.key)).length;
              const line = (label: string, list: typeof s.entries, total: number | undefined, href: string, sub = false) => (
                <Link key={href} href={href} className={'cklink' + (sub ? ' sub' : '')} style={{ ['--c' as string]: s.color }}>
                  <span>All {label}</span>
                  <small>
                    {user ? `${got(list)} / ` : ''}
                    {total || list.length}
                  </small>
                </Link>
              );
              return (
                <div key={s.id} className="ckgroup">
                  {line(s.name, s.entries, s.totals[''], `/games/${game.id}/checklist?section=${s.id}`)}
                  {subs.map((n) =>
                    line(
                      n,
                      s.entries.filter((e) => e.category.trim() === n),
                      s.totals[n],
                      `/games/${game.id}/checklist?section=${s.id}&sub=${encodeURIComponent(n)}`,
                      true,
                    ),
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="empty">No compendium for {game.name} yet.</div>
        )}
      </div>
    );

  const sub = str(sp.sub);
  const list = sec.entries.filter((e) => !sub || e.category.trim() === sub);
  // numbered items first, in number order; the rest in the order they were added
  const sorted = [...list].sort((a, b) => (a.nth ?? 1e9) - (b.nth ?? 1e9));
  const here = `/games/${game.id}/checklist?section=${sec.id}`;
  return (
    <>
    <JsonLd
      data={[
        breadcrumbs([
          [game.name, `/games/${game.id}`],
          ['Checklists', `/games/${game.id}/checklist`],
          [sec.name, here],
          ...(sub ? [[sub, `${here}&sub=${encodeURIComponent(sub)}`] as [string, string]] : []),
        ]),
        {
          '@type': 'ItemList',
          name: `${game.name}: ${sub || sec.name}`,
          numberOfItems: sorted.length,
          itemListElement: sorted.slice(0, 200).map((e, n) => ({ '@type': 'ListItem', position: n + 1, name: e.name })),
        },
      ]}
    />
    <ChecklistClient
      game={game}
      section={{ id: sec.id, name: sec.name, color: sec.color }}
      sub={sub}
      total={(sub ? sec.totals[sub] : undefined) || (!sub ? sec.totals[''] : undefined) || null}
      items={sorted}
      data={{ entries: comp.entries, linked: comp.linked }}
      collected={comp.collected}
      signedIn={!!user}
      hasMap={!!gmap}
    />
    </>
  );
}
