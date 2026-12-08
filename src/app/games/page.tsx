import type { Metadata } from 'next';
import Link from 'next/link';
import { supabaseServer } from '@/lib/supabase/server';
import { GameCard } from '@/components/bits';
import type { Game } from '@/lib/types';

export const metadata: Metadata = { title: 'All games' };
const PER = 48;

export default async function Games(props: PageProps<'/games'>) {
  const sp = await props.searchParams;
  const q = typeof sp.q === 'string' ? sp.q.replace(/[%,()*\\]/g, ' ').trim().slice(0, 80) : '';
  const page = Math.max(1, Number(sp.page) || 1);
  const sb = await supabaseServer();
  let query = sb.from('games').select('*', { count: 'exact' }).order('name');
  if (q) query = query.ilike('name', `%${q}%`);
  const { data, count } = await query.range((page - 1) * PER, page * PER - 1);
  const games = (data || []) as Game[];
  const { data: counts } = await sb.from('guides').select('game_id').eq('status', 'published').in('game_id', games.map((g) => g.id).concat(['_']));
  const per = new Map<string, number>();
  for (const r of counts || []) per.set(r.game_id, (per.get(r.game_id) || 0) + 1);
  const pages = Math.max(1, Math.ceil((count || 0) / PER));
  const href = (p: number) => `/games?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) })}`;
  return (
    <div className="wrap" style={{ paddingBlock: '32px 8px' }}>
      <div className="sechead">
        <h1 style={{ fontSize: 'clamp(32px,4vw,46px)' }}>All games</h1>
        <span className="mute">{count ?? 0} games</span>
      </div>
      <form className="search" action="/games" method="get" role="search" style={{ marginBottom: 20 }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-4-4" />
        </svg>
        <input type="search" name="q" defaultValue={q} placeholder="Find a game" aria-label="Find a game" />
      </form>
      {games.length ? (
        <div className="shelf">
          {games.map((g) => (
            <GameCard key={g.id} game={g} count={per.get(g.id) || 0} />
          ))}
        </div>
      ) : (
        <div className="empty">No games match “{q}”.</div>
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
