import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { currentUser, supabaseServer } from '@/lib/supabase/server';
import { listGuides, myProgress } from '@/lib/queries';
import { loadCompendium } from '@/lib/compendium';
import { Cover, GuideRow, SortSeg, TypeChips } from '@/components/bits';
import type { Game } from '@/lib/types';

export async function generateMetadata(props: PageProps<'/games/[id]'>): Promise<Metadata> {
  const { id } = await props.params;
  const sb = await supabaseServer();
  const { data } = await sb.from('games').select('name').eq('id', id).maybeSingle();
  return { title: data ? `${data.name} guides` : 'Game not found' };
}

export default async function GamePage(props: PageProps<'/games/[id]'>) {
  const { id } = await props.params;
  const sp = await props.searchParams;
  const type = typeof sp.type === 'string' ? sp.type : undefined;
  const sort = sp.sort === 'new' ? 'new' : 'top';
  const { sb, user } = await currentUser();
  const { data } = await sb.from('games').select('*').eq('id', id).maybeSingle();
  if (!data) notFound();
  const g = data as Game;
  const [all, prog, comp] = await Promise.all([listGuides(sb, { game: id, sort }), myProgress(sb, user?.id), loadCompendium(sb, id, user?.id)]);
  const shown = type ? all.filter((x) => x.type === type) : all;
  const total = Object.keys(comp.entries).length;
  return (
    <>
      <section className="wrap gban">
        <Cover game={g} />
        <div>
          <div className="crumb">
            <Link href="/">Browse</Link> /{' '}
            {g.series ? (
              <>
                <Link href={`/games?series=${encodeURIComponent(g.series)}`}>{g.series}</Link> /{' '}
              </>
            ) : null}
            {g.name}
          </div>
          <h1>
            {g.name}
            {g.is_sample ? <span className="tag">Sample game</span> : null}
          </h1>
          <p className="mute" style={{ margin: '0 0 16px' }}>
            {[g.genre, g.release_year].filter(Boolean).join(' · ')} · {all.length} guide{all.length === 1 ? '' : 's'}
          </p>
          {g.platforms ? (
            <p className="platforms">
              {g.platforms.split(/,\s*/).map((p) => (
                <span key={p}>{p}</span>
              ))}
            </p>
          ) : null}
          <Link className="btn pri" href={`/write?game=${g.id}`}>
            Write a guide for {g.name}
          </Link>
        </div>
      </section>

      {comp.sections.length ? (
        <section className="wrap sec" style={{ paddingTop: 8 }}>
          <div className="sechead">
            <h2>Compendium</h2>
            <Link className="btn" href={`/games/${g.id}/compendium`}>
              Open compendium{user ? ` · ${comp.collected.length}/${total}` : ''}
            </Link>
          </div>
          <div className="cbars">
            {comp.sections.map((s) => {
              const n = s.entries.filter((e) => comp.collected.includes(e.key)).length,
                t = s.entries.length;
              return (
                <Link className="cbar" key={s.id} href={`/games/${g.id}/compendium?section=${s.id}`}>
                  <span>{s.name}</span>
                  <small>{user ? `${n}/${t}` : `${t} entries`}</small>
                  <div className="bar">
                    <b style={{ width: `${t ? Math.round((n / t) * 100) : 0}%`, background: s.color }} />
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      ) : (
        <section className="wrap" style={{ paddingBottom: 8 }}>
          <div className="cstrip">
            <div>
              <h2>Compendium</h2>
              <p className="mute">No compendium yet. Start one for animals, birds, weapons, outfits or anything players collect. Guides can then fill it in as readers tick steps.</p>
            </div>
            <Link className="btn" href={`/games/${g.id}/compendium`}>
              Start a compendium
            </Link>
          </div>
        </section>
      )}

      <section className="wrap sec" style={{ paddingTop: 8 }}>
        <div className="sechead">
          <h2>Guides</h2>
          {all.length > 1 ? <SortSeg base={`/games/${g.id}`} sort={sort} extra={{ type }} /> : null}
        </div>
        {all.length > 1 ? <TypeChips base={`/games/${g.id}`} type={type} extra={{ sort: sort === 'new' ? 'new' : undefined }} only={[...new Set(all.map((x) => x.type))]} /> : null}
        <div className="glist">
          {shown.length ? (
            shown.map((x) => <GuideRow key={x.id} g={x} done={prog.get(x.id)?.done} />)
          ) : (
            <div className="empty">No guides for {g.name} yet. Be the first: 100%, lore, speedrun or anything in between.</div>
          )}
        </div>
      </section>
    </>
  );
}
