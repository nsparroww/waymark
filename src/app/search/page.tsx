import type { Metadata } from 'next';
import Link from 'next/link';
import { supabaseServer } from '@/lib/supabase/server';
import { searchAll } from '@/lib/search';
import { guidePath } from '@/lib/guide-url';

export const metadata: Metadata = { title: 'Search' };

function Mark({ text, q }: { text: string; q: string }) {
  const words = q.toLowerCase().split(' ').filter(Boolean);
  if (!words.length) return <>{text}</>;
  const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return (
    <>
      {text.split(re).map((part, i) => (words.includes(part.toLowerCase()) ? <mark key={i}>{part}</mark> : part))}
    </>
  );
}

export default async function SearchPage(props: PageProps<'/search'>) {
  const sp = await props.searchParams;
  const raw = typeof sp.q === 'string' ? sp.q : '';
  const gameId = typeof sp.game === 'string' && /^[\w-]{1,80}$/.test(sp.game) ? sp.game : undefined;
  const sb = await supabaseServer();
  const [res, { data: game }] = await Promise.all([searchAll(sb, raw, gameId), gameId ? sb.from('games').select('id,name').eq('id', gameId).maybeSingle() : Promise.resolve({ data: null })]);
  const q = res.q;
  const hl = [...new Set(res.qs.join(' ').split(' '))].join(' ');
  const total = res.games.length + res.guides.length + res.steps.length + res.entries.length;
  // nothing found: offer the guides people can read right now
  const { data: fallback } =
    q.length >= 2 && !total
      ? await sb.from('guides').select('id,title,game:games(name)').eq('status', 'published').order('updated_at', { ascending: false }).limit(6)
      : { data: null };
  return (
    <div className="wrap srch">
      <form className="srch-f" action="/search" role="search">
        <input type="search" name="q" defaultValue={raw} placeholder={game ? `Search ${game.name}: items, steps, places…` : 'Search games, guides, steps, items…'} aria-label="Search" autoFocus={!raw} />
        {game ? <input type="hidden" name="game" value={game.id} /> : null}
        <button className="btn pri" type="submit">
          Search
        </button>
      </form>
      {game ? (
        <p className="mute small" style={{ margin: '0 0 8px' }}>
          Only in {game.name}. <Link href={`/search?q=${encodeURIComponent(raw)}`}>Search everywhere</Link>
        </p>
      ) : null}
      {q.length < 2 ? (
        <p className="mute">Type at least two letters. Search covers game names, guide titles, every step in every guide, and every compendium entry with its map pin.</p>
      ) : !total ? (
        <>
          <p className="mute">
            Nothing found for “{q}”. Short names work too, like “gta 6” or “botw”. Is it a game? <Link href="/requests">Request it</Link> so a writer picks it up.
          </p>
          {fallback?.length ? (
            <section>
              <h2>Guides you can read now</h2>
              <ul className="srch-l">
                {fallback.map((g) => (
                  <li key={g.id}>
                    <Link className="srch-t" href={guidePath(g)}>
                      {g.title}
                    </Link>
                    <div className="mute small">{(g.game as unknown as { name: string } | null)?.name}</div>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      ) : (
        <>
          {res.entries.length ? (
            <section>
              <h2>Compendium</h2>
              <ul className="srch-l">
                {res.entries.map((e) => (
                  <li key={e.gameId + e.key}>
                    <Link className="srch-t" href={`/games/${e.gameId}/compendium/${e.key}`}>
                      <Mark text={e.name} q={hl} />
                    </Link>
                    <div className="mute small">
                      {[gameId ? '' : e.game, e.section, e.sub].filter(Boolean).join(' · ')}
                      {e.where ? (
                        <>
                          {' · '}
                          <Mark text={e.where} q={hl} />
                        </>
                      ) : null}
                    </div>
                    {e.onMap ? (
                      <Link className="srch-map" href={`/games/${e.gameId}/map?pin=${e.key}`}>
                        📍 On the map
                      </Link>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {res.steps.length ? (
            <section>
              <h2>Guide steps</h2>
              <ul className="srch-l">
                {res.steps.map((s) => (
                  <li key={s.gid + s.cid}>
                    <Link className="srch-t" href={`/guides/${s.gid}#${s.cid}`}>
                      <Mark text={s.text} q={hl} />
                    </Link>
                    <div className="mute small">{[s.guide, s.section].filter(Boolean).join(' · ')}</div>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {res.guides.length ? (
            <section>
              <h2>Guides</h2>
              <ul className="srch-l">
                {res.guides.map((g) => (
                  <li key={g.id}>
                    <Link className="srch-t" href={guidePath(g)}>
                      <Mark text={g.title} q={hl} />
                    </Link>
                    <div className="mute small">{g.game}</div>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {res.games.length ? (
            <section>
              <h2>Games</h2>
              <ul className="srch-l">
                {res.games.map((g) => (
                  <li key={g.id}>
                    <Link className="srch-t" href={`/games/${g.id}`}>
                      <Mark text={g.name} q={hl} />
                    </Link>
                    {g.series ? <div className="mute small">{g.series}</div> : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
