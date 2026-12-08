import Link from 'next/link';
import { currentUser } from '@/lib/supabase/server';
import { listGuides, myProgress, GUIDE_LIST } from '@/lib/queries';
import { bySeries, GameCard, GuideRow, SortSeg, TypeBadge, TypeChips } from '@/components/bits';
import { HOLLOW, pinG } from '@/lib/art';
import { render } from '@/lib/format';
import type { Game, GuideDoc, GuideListItem } from '@/lib/types';

export default async function Home(props: PageProps<'/'>) {
  const sp = await props.searchParams;
  const q = typeof sp.q === 'string' ? sp.q : '';
  const type = typeof sp.type === 'string' ? sp.type : undefined;
  const sort = sp.sort === 'new' ? 'new' : 'top';
  const { sb, user } = await currentUser();

  const [guides, prog, { data: gameRows }, { data: counts }] = await Promise.all([
    listGuides(sb, { q, type, sort }),
    myProgress(sb, user?.id),
    q
      ? sb.from('games').select('*').ilike('name', `%${q.replace(/[%,()*\\]/g, ' ').trim()}%`).order('name').limit(24)
      : sb.from('games').select('*').order('name').limit(200),
    sb.from('guides').select('game_id').eq('status', 'published').limit(5000),
  ]);
  const perGame = new Map<string, number>();
  for (const r of counts || []) perGame.set(r.game_id, (perGame.get(r.game_id) || 0) + 1);
  const allGames = (gameRows || []) as Game[];
  const games = [...allGames].sort((a, b) => (perGame.get(b.id) || 0) - (perGame.get(a.id) || 0) || a.name.localeCompare(b.name)).slice(0, 24);
  const shelves = bySeries(allGames, true);

  // Continue where you left off
  let cont: { g: GuideListItem; done: number; next?: string }[] = [];
  if (user && prog.size) {
    const ids = [...prog.keys()];
    const { data } = await sb.from('guides').select(GUIDE_LIST + ',body,pins,images,map,game_id').in('id', ids);
    const rows = (data || []) as unknown as (GuideListItem & GuideDoc)[];
    const { data: mine } = await sb.from('guide_progress').select('guide_id,check_id').eq('user_id', user.id).in('guide_id', ids);
    const doneSet = new Set((mine || []).map((r) => r.guide_id + '|' + r.check_id));
    cont = rows
      .map((g) => {
        const r = render(g);
        const done = r.checks.filter((c) => doneSet.has(g.id + '|' + c)).length;
        const next = r.checks.find((c) => !doneSet.has(g.id + '|' + c));
        return { g, done, next: next ? r.checkText[next] : undefined, last: prog.get(g.id)?.last || '' };
      })
      .filter((x) => x.done > 0 && x.next)
      .sort((a, b) => b.last.localeCompare(a.last))
      .slice(0, 3);
  }

  const feat = guides.find((g) => g.pin_count > 0) || guides[0];
  const { data: featDoc } = feat ? await sb.from('guides').select('pins,map').eq('id', feat.id).single() : { data: null };
  const featPins = (featDoc?.pins || []) as GuideDoc['pins'];

  return (
    <>
      <section className="wrap intro">
        <div>
          <h1>Walkthroughs written by players</h1>
          <p>100% routes with maps and checklists, lore guides that separate canon from theory, and speedrun routes with a splits timer built in. Anyone can write one.</p>
        </div>
        <form className="search" action="/" method="get" role="search">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-4-4" />
          </svg>
          <input type="search" name="q" defaultValue={q} placeholder="Search games and guides" aria-label="Search games and guides" />
        </form>
      </section>

      {cont.length ? (
        <section className="wrap" style={{ paddingBottom: 28 }}>
          <div className="sechead" style={{ marginBottom: 12 }}>
            <h2 style={{ fontSize: 24 }}>Continue where you left off</h2>
          </div>
          <div className="glist">
            {cont.map((c) => (
              <GuideRow key={c.g.id} g={c.g} done={c.done} next={c.next} />
            ))}
          </div>
        </section>
      ) : null}

      {feat && !q && featDoc?.map ? (
        <section className="feature">
          <svg viewBox="0 0 1000 640" preserveAspectRatio="xMidYMid slice" aria-hidden="true" dangerouslySetInnerHTML={{ __html: HOLLOW + featPins.map((p) => pinG(p, 640, 1.15)).join('') }} />
          <div className="fcard">
            <TypeBadge type={feat.type} />{' '}
            <span className="mute" style={{ fontSize: 14.5 }}>
              Featured guide
            </span>
            <h2>{feat.title}</h2>
            <p>{feat.summary}</p>
            <div className="stats">
              <span>
                <b>{feat.check_count}</b> checks
              </span>
              <span>
                <b>{feat.pin_count}</b> map pins
              </span>
              <span>
                <b>{feat.like_count}</b> found it helpful
              </span>
            </div>
            <Link className="btn pri" href={`/guides/${feat.id}`}>
              Open the guide
            </Link>
          </div>
        </section>
      ) : null}

      {q ? (
        <section className="wrap sec">
          <div className="sechead">
            <h2>Matching games</h2>
            <Link href="/games">All games</Link>
          </div>
          {games.length ? (
            <div className="shelf">
              {games.map((g) => (
                <GameCard key={g.id} game={g} count={perGame.get(g.id) || 0} />
              ))}
            </div>
          ) : (
            <div className="empty">No games match. Try another name.</div>
          )}
        </section>
      ) : (
        shelves.map((sh) => (
          <section key={sh.series} className="wrap sec series">
            <div className="sechead">
              <h2>{sh.series}</h2>
              <Link href={sh.key ? `/games?series=${encodeURIComponent(sh.key)}` : '/games'}>
                All {sh.games.length} games
              </Link>
            </div>
            <div className="rowscroll">
              {sh.games.map((g) => (
                <GameCard key={g.id} game={g} count={perGame.get(g.id) || 0} short />
              ))}
            </div>
          </section>
        ))
      )}

      <section className="wrap sec">
        <div className="sechead">
          <h2>Guides</h2>
          <SortSeg base="/" sort={sort} extra={{ q: q || undefined, type }} />
        </div>
        <TypeChips base="/" type={type} extra={{ q: q || undefined, sort: sort === 'new' ? 'new' : undefined }} />
        <div className="glist">
          {guides.length ? (
            guides.map((g) => <GuideRow key={g.id} g={g} done={prog.get(g.id)?.done} />)
          ) : (
            <div className="empty">
              No guides yet{q ? ' for this search' : ''}. <Link href="/write">Write one</Link>.
            </div>
          )}
        </div>
      </section>
    </>
  );
}
