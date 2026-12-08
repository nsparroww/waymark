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
    str(sp.section) ? sb.from('compendium_sections').select('name').eq('id', str(sp.section)).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const what = str(sp.sub) || s?.name;
  return { title: g ? `${what ? `All ${what}` : 'Checklists'} · ${g.name}` : 'Checklist' };
}

export default async function ChecklistPage(props: PageProps<'/games/[id]/checklist'>) {
  const { id } = await props.params;
  const sp = await props.searchParams;
  const { sb, user } = await currentUser();
  const { data: game } = await sb.from('games').select('id,name').eq('id', id).maybeSingle();
  if (!game) notFound();
  const [comp, { data: gmap }] = await Promise.all([loadCompendium(sb, id, user?.id), sb.from('game_maps').select('game_id').eq('game_id', id).maybeSingle()]);
  const sec = comp.sections.find((s) => s.id === str(sp.section));

  if (!sec)
    return (
      <div className="wrap" style={{ paddingBlock: 24 }}>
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
  return (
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
  );
}
