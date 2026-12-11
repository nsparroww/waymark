/* eslint-disable @next/next/no-img-element -- cover art from the games table, sized by CSS */
import { partPlural, type GuideSetup } from '@/lib/setup';
import { continueReading } from '@/lib/hub';
import Link from 'next/link';
import { query, type Viewer } from '@/lib/viewer';
import { listGuides, matchGameIds, myProgress } from '@/lib/queries';
import { GameCard, GuideRow, SortSeg, TypeBadge, TypeChips } from '@/components/bits';
import { mediaUrl } from '@/lib/media';
import type { Game } from '@/lib/types';
import type { Metadata } from 'next';
import JsonLd from '@/components/JsonLd';
import { abs } from '@/lib/seo';
import { guidePath } from '@/lib/guide-url';

export const homeMetadata: Metadata = {
  // searches and filters (?q=, ?type=) are the same page to Google; the RSS link is kept because alternates replace the layout's
  alternates: { canonical: '/', types: { 'application/rss+xml': [{ url: '/feed.xml', title: 'HundroRun: new guides and updates' }] } },
};

export const homePage = (v: Viewer) =>
  async function Home(props: PageProps<'/'>) {
  const sp = await query(v, props.searchParams);
  const q = typeof sp.q === 'string' ? sp.q : '';
  const type = typeof sp.type === 'string' ? sp.type : undefined;
  const sort = sp.sort === 'new' ? 'new' : 'top';
  const { sb, user } = await v.who();

  const [guides, prog, { data: gameRows }, { data: counts }, recent] = await Promise.all([
    listGuides(sb, { q, type, sort }),
    myProgress(sb, user?.id),
    q
      ? matchGameIds(sb, q).then((ids) => sb.from('games').select('*').in('id', ids.slice(0, 24).concat(['_'])).order('name'))
      : sb.from('games').select('*').order('name').limit(200),
    sb.from('guides').select('game_id').eq('status', 'published').limit(5000),
    q || type ? Promise.resolve([]) : listGuides(sb, { sort: 'new', limit: 10 }),
  ]);
  // writers worth following and games players are waiting for (home page only)
  const [{ data: byWriter }, { data: wanted }] = q || type
    ? [{ data: [] }, { data: [] }]
    : await Promise.all([
        sb.from('guides').select('author_id,like_count,updated_at,author:profiles(username)').eq('status', 'published').not('author_id', 'is', null).limit(5000),
        sb.rpc('wanted_guides'),
      ]);
  const writerMap = new Map<string, { name: string; guides: number; helpful: number; last: string }>();
  for (const r of (byWriter || []) as unknown as { author_id: string; like_count: number; updated_at: string; author: { username: string } | null }[]) {
    if (!r.author?.username) continue;
    const w = writerMap.get(r.author_id) || { name: r.author.username, guides: 0, helpful: 0, last: '' };
    w.guides++;
    w.helpful += r.like_count || 0;
    if (r.updated_at > w.last) w.last = r.updated_at;
    writerMap.set(r.author_id, w);
  }
  const writers = [...writerMap.values()].sort((a, b) => b.helpful - a.helpful || b.guides - a.guides || b.last.localeCompare(a.last)).slice(0, 8);
  const want = ((wanted || []) as { game_id: string; name: string; wants: number; guides: number }[]).filter((w) => w.wants > 0 && !w.guides).slice(0, 6);
  const perGame = new Map<string, number>();
  for (const r of counts || []) perGame.set(r.game_id, (perGame.get(r.game_id) || 0) + 1);
  const allGames = (gameRows || []) as Game[];
  const games = [...allGames].sort((a, b) => (perGame.get(b.id) || 0) - (perGame.get(a.id) || 0) || a.name.localeCompare(b.name)).slice(0, 24);
  const withGuides = allGames.filter((g) => perGame.get(g.id)).sort((a, b) => (perGame.get(b.id) || 0) - (perGame.get(a.id) || 0));
  const totalGuides = counts?.length || 0;

  // Continue where you left off
  const cont = await continueReading(sb, user?.id, prog);

  // the featured guide: the most helpful one with real content in it
  const feat = q || type ? null : [...guides].sort((a, b) => b.like_count - a.like_count || b.check_count - a.check_count)[0] || null;
  const featArt = feat?.game?.cover_url ? mediaUrl(feat.game.cover_url) : '';
  // what the writer calls a section (Guide setup); '*' so this works before the setup column exists
  const featSetup = feat ? ((await sb.from('guides').select('*').eq('id', feat.id).maybeSingle()).data?.setup as GuideSetup | undefined) : undefined;

  return (
    <>
      <JsonLd
        data={[
          { '@type': 'WebSite', '@id': abs('/#website'), name: 'HundroRun', url: abs('/'), description: 'Game walkthroughs written by players: 100% routes with maps and checklists, lore guides and speedrun routes.', publisher: { '@id': abs('/#org') }, inLanguage: 'en' },
          { '@type': 'Organization', '@id': abs('/#org'), name: 'HundroRun', url: abs('/'), logo: abs('/icons/icon-512.png') },
        ]}
      />
      <section className="wrap intro">
        <div>
          <img className="intro-mascot" src="/brand/mascot.png" width={150} height={150} alt="" />
          <h1>Walkthroughs written by players</h1>
          <p>Love a game? Write its guide your way: 100% checklists, speedrun routes, boss guides or lore. Readers tick it off as they play and follow you for updates.</p>
          <div className="intro-cta">
            <Link className="btn pri" href="/write">
              Write a guide for your game
            </Link>
            <Link className="btn" href="/games">
              Browse games
            </Link>
          </div>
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

      {recent.length ? (
        <section className="wrap sec">
          <div className="sechead">
            <h2>New and updated guides</h2>
            <Link href="/?sort=new#guides">See all</Link>
          </div>
          <div className="rowscroll rrow">
            {recent.map((g) => (
              <Link key={g.id} href={guidePath(g)} className="rcard">
                {g.game?.cover_url ? <img src={mediaUrl(g.game.cover_url)} alt="" loading="lazy" /> : <span className="rcard-noart" />}
                <span className="rcard-body">
                  <TypeBadge type={g.type} />
                  <b>{g.title}</b>
                  <span className="mute">
                    {g.game?.name} · by {g.author?.username || g.author_name || 'a player'}
                  </span>
                  <span className="rcard-when">
                    Updated {ago(g.updated_at)} · v{g.version}
                  </span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {writers.length ? (
        <section className="wrap sec">
          <div className="sechead">
            <h2>Writers to follow</h2>
            <span className="mute small">Follow a writer to hear when their guides change</span>
          </div>
          <div className="rowscroll wrow">
            {writers.map((w) => (
              <Link key={w.name} href={`/u/${encodeURIComponent(w.name)}`} className="wcard">
                <span className="wcard-av" aria-hidden="true">
                  {w.name.slice(0, 1).toUpperCase()}
                </span>
                <b>{w.name}</b>
                <span className="mute small">
                  {w.guides} guide{w.guides === 1 ? '' : 's'}
                  {w.helpful ? ` · ${w.helpful} found helpful` : ''}
                </span>
                <span className="mute small">Active {ago(w.last)}</span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {!q && !type ? (
        <section className="wrap sec">
          <div className="writebox">
            <div>
              <h2>Your game isn’t here? Write the first guide.</h2>
              <p className="mute">
                Any game works, from a 1986 classic to last week’s indie. Pick it, choose what kind of guide it is, and start with one step.
              </p>
              {want.length ? (
                <div className="writebox-want">
                  <span className="small">Players are waiting for:</span>
                  {want.map((w) => (
                    <Link key={w.game_id} className="chip sm" href={`/write?game=${encodeURIComponent(w.game_id)}`}>
                      {w.name} <span className="mute">· {w.wants}</span>
                    </Link>
                  ))}
                </div>
              ) : null}
            </div>
            <Link className="btn pri" href="/write">
              Start writing
            </Link>
          </div>
        </section>
      ) : null}

      {feat ? (
        <section className="wrap">
          <Link className="hero" href={guidePath(feat)}>
            {featArt ? <img className="hero-bg" src={featArt} alt="" aria-hidden="true" fetchPriority="high" /> : null}
            <div className="hero-in">
              {featArt ? <img className="hero-box" src={featArt} alt={`${feat.game?.name} cover`} fetchPriority="high" /> : null}
              <div className="hero-t">
                <span className="hero-k">
                  <TypeBadge type={feat.type} /> Featured guide{feat.game ? ` · ${feat.game.name}` : ''}
                </span>
                <h2>{feat.title}</h2>
                {feat.summary ? <p>{feat.summary}</p> : null}
                <div className="hero-stats">
                  <span>
                    <b>{feat.check_count}</b> steps
                  </span>
                  {feat.section_count > 1 ? (
                    <span>
                      <b>{feat.section_count}</b> {partPlural(featSetup).toLowerCase()}
                    </span>
                  ) : null}
                  {feat.like_count ? (
                    <span>
                      <b>{feat.like_count}</b> found it helpful
                    </span>
                  ) : null}
                  <span>by {feat.author?.username || feat.author_name || 'a player'}</span>
                </div>
                <span className="btn pri">Open the guide →</span>
              </div>
            </div>
          </Link>
        </section>
      ) : null}

      {!q && withGuides.length ? (
        <section className="wrap sec">
          <div className="sechead">
            <h2>Games with guides</h2>
            <span className="mute small">
              {totalGuides} guide{totalGuides === 1 ? '' : 's'} so far
            </span>
          </div>
          <div className="rowscroll">
            {withGuides.map((g) => (
              <GameCard key={g.id} game={g} count={perGame.get(g.id) || 0} />
            ))}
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
      ) : null}

      <section className="wrap sec" id="guides">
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
};

/** "5 min ago", "3 h ago", "2 days ago", then a date. */
function ago(iso: string) {
  const m = Math.max(0, (Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${Math.round(m)} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  if (m < 10080) return `${Math.round(m / 1440)} day${Math.round(m / 1440) === 1 ? '' : 's'} ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

