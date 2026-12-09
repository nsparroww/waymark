import type { Metadata } from 'next';
import { matchGameIds } from '@/lib/queries';
import Link from 'next/link';
import { supabaseServer } from '@/lib/supabase/server';
import { bySeries, GameCard } from '@/components/bits';
import type { Game } from '@/lib/types';
import { slug } from '@/lib/format';

export const metadata: Metadata = {
  title: 'All games: walkthroughs, checklists & maps',
  description: 'Every game on HundroRun, grouped by series: player-written 100% walkthroughs, collectible checklists, trophy guides and interactive maps.',
  alternates: { canonical: '/games' },
};
const PER = 48;

export default async function Games(props: PageProps<'/games'>) {
  const sp = await props.searchParams;
  const q = typeof sp.q === 'string' ? sp.q.replace(/[%,()*\\]/g, ' ').trim().slice(0, 80) : '';
  const series = typeof sp.series === 'string' ? sp.series.slice(0, 80) : '';
  const page = Math.max(1, Number(sp.page) || 1);
  const sb = await supabaseServer();

  // Searching pages through a flat list; browsing shows every game grouped by series.
  let query = sb.from('games').select('*', { count: 'exact' }).order('name');
  // a search matches short names too ("gta 6", "botw"), then pages through the matches
  const ids = q ? await matchGameIds(sb, q) : [];
  if (q) query = query.in('id', ids.concat(['_'])).limit(1000);
  else if (series) query = query.eq('series', series).limit(1000);
  else query = query.limit(1000);
  const { data, count } = await query;
  const games = (q ? (data || []).slice((page - 1) * PER, page * PER) : data || []) as Game[];

  const { data: counts } = await sb.from('guides').select('game_id').eq('status', 'published').in('game_id', games.map((g) => g.id).concat(['_']));
  const per = new Map<string, number>();
  for (const r of counts || []) per.set(r.game_id, (per.get(r.game_id) || 0) + 1);

  const groups = q ? [] : bySeries(games);
  const allSeries = q || series ? [] : groups.filter((g) => g.key).map((g) => g.key);
  const pages = q ? Math.max(1, Math.ceil((count || 0) / PER)) : 1;
  const href = (p: number) => `/games?${new URLSearchParams({ q, page: String(p) })}`;

  return (
    <div className="wrap" style={{ paddingBlock: '32px 8px' }}>
      <div className="crumb">
        <Link href="/">Browse</Link> / {series ? <Link href="/games">All games</Link> : 'All games'}
        {series ? ` / ${series}` : ''}
      </div>
      <div className="sechead" style={{ marginTop: 6 }}>
        <h1 style={{ fontSize: 'clamp(32px,4vw,46px)' }}>{series || 'All games'}</h1>
        <span className="mute">
          {count ?? 0} games · <Link href="/requests">Request a game</Link>
        </span>
      </div>
      <form className="search" action="/games" method="get" role="search" style={{ marginBottom: 16 }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-4-4" />
        </svg>
        <input type="search" name="q" defaultValue={q} placeholder="Find a game" aria-label="Find a game" />
      </form>
      {allSeries.length > 1 ? (
        <div className="chips" style={{ marginBottom: 8 }}>
          {allSeries.map((s) => (
            <a key={s} className="chip" href={`#${slug(s)}`}>
              {s}
            </a>
          ))}
        </div>
      ) : null}

      {q ? (
        games.length ? (
          <div className="shelf">
            {games.map((g) => (
              <GameCard key={g.id} game={g} count={per.get(g.id) || 0} />
            ))}
          </div>
        ) : (
          <div className="empty">
            No games match “{q}”. <Link href="/requests">Request it</Link>
          </div>
        )
      ) : groups.length ? (
        groups.map((grp) => (
          <section key={grp.series} id={grp.key ? slug(grp.key) : 'more'} className="sec series" style={{ paddingTop: 20 }}>
            {series ? null : (
              <div className="sechead">
                <h2>{grp.series}</h2>
                <span className="mute">{grp.games.length} games, oldest first</span>
              </div>
            )}
            <div className="shelf">
              {grp.games.map((g) => (
                <GameCard key={g.id} game={g} count={per.get(g.id) || 0} short />
              ))}
            </div>
          </section>
        ))
      ) : (
        <div className="empty">No games yet.</div>
      )}

      {pages > 1 ? (
        <div style={{ display: 'flex', gap: 8, marginTop: 20, alignItems: 'center' }}>
          {page > 1 ? <Link className="btn" href={href(page - 1)}>Previous</Link> : null}
          <span className="mute">Page {page} of {pages}</span>
          {page < pages ? <Link className="btn" href={href(page + 1)}>Next</Link> : null}
        </div>
      ) : null}
    </div>
  );
}
