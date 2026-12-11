import { itemsOnly, trophySection } from '@/lib/trophies';
import { abs, bothNames, breadcrumbs, searchName, shortGame } from '@/lib/seo';
import JsonLd from '@/components/JsonLd';
import type { Metadata } from 'next';
/* eslint-disable @next/next/no-img-element -- the map preview is a user upload or a site file */
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { query, type Viewer } from '@/lib/viewer';
import { listGuides, myProgress } from '@/lib/queries';
import { loadCompendium } from '@/lib/compendium';
import { Cover, GuideRow, SortSeg, TypeChips } from '@/components/bits';
import type { Game } from '@/lib/types';
import { startPlaythrough } from '@/app/play/actions';
import { continueReading, latestForGame } from '@/lib/hub';
import { mediaUrl } from '@/lib/media';
import { render } from '@/lib/format';
import type { GuideDoc } from '@/lib/types';
import GuideWant from '@/components/GuideWant';
import { LocalContinueButton, LocalProgressCard, type LocalGuide } from './LocalProgress';

export const gameMetadata = (v: Viewer) => async (props: PageProps<'/games/[id]'>): Promise<Metadata> => {
  const { id } = await props.params;
  const sb = await v.db();
  const { data } = await sb.from('games').select('name').eq('id', id).maybeSingle();
  if (!data) return { title: 'Game not found' };
  // a game with no published guide and no collectibles is an empty shell: keep it out of search until it has something
  const [{ count: guides }, { count: entries }] = await Promise.all([
    sb.from('guides').select('id', { count: 'exact', head: true }).eq('game_id', id).eq('status', 'published'),
    sb.from('compendium_entries').select('key', { count: 'exact', head: true }).eq('game_id', id),
  ]);
  const empty = !guides && !entries;
  return {
    ...(empty ? { robots: { index: false, follow: true } } : {}),
    title: `${shortGame(data.name)} walkthrough, guides & collectibles map`,
    description: `${bothNames(data.name)} guides written by players: 100% walkthroughs with checklists, every collectible location, and an interactive map. Track your progress as you play.`,
    alternates: { canonical: `/games/${id}` },
  };
};


export const gamePage = (v: Viewer) =>
  async function GamePage(props: PageProps<'/games/[id]'>) {
  const { id } = await props.params;
  const sp = await query(v, props.searchParams);
  const type = typeof sp.type === 'string' ? sp.type : undefined;
  const sort = sp.sort === 'new' ? 'new' : 'top';
  const { sb, user } = await v.who();
  const { data } = await sb.from('games').select('*').eq('id', id).maybeSingle();
  if (!data) notFound();
  const g = data as Game;
  const [all, prog, full, { data: gmap }] = await Promise.all([listGuides(sb, { game: id, sort }), myProgress(sb, user?.id), loadCompendium(sb, id, user?.id), sb.from('game_maps').select('src').eq('game_id', id).maybeSingle()]);
  const comp = itemsOnly(full);
  const tro = trophySection(full);
  const troGot = tro ? tro.entries.filter((e) => full.collected.includes(e.key)).length : 0;
  const [cont, latest] = await Promise.all([continueReading(sb, user?.id, prog, { game: id, limit: 3 }), latestForGame(sb, id, comp.sections)]);
  const pinned = Object.values(comp.entries).filter((e) => e.x != null).length;
  const { data: drafts } = user
    ? await sb.from('guides').select('id,title,type,status,check_count,updated_at').eq('game_id', id).eq('author_id', user.id).in('status', ['draft', 'published']).order('updated_at', { ascending: false })
    : { data: null };
  const shown = type ? all.filter((x) => x.type === type) : all;
  // the 100% guide with the most in it (an empty extra draft never hides the real one)
  const my100 = drafts?.filter((d) => d.type === 'complete').sort((a, b) => b.check_count - a.check_count)[0];
  const total = Object.keys(comp.entries).length;
  const pct = total ? Math.round((comp.collected.length / total) * 100) : 0;
  // not signed in: the steps of the game's guides, so this browser's ticks can say where to pick up
  let localGuides: LocalGuide[] = [];
  if (!user && all.length) {
    const { data: bodies } = await sb.from('guides').select('id,title,body,pins,images,map,game_id').in('id', all.slice(0, 5).map((x) => x.id));
    localGuides = ((bodies || []) as GuideDoc[]).map((d) => {
      const r = render(d);
      return { id: d.id, title: d.title, checks: r.checks, text: r.checkText };
    });
  }
  return (
    <>
      <JsonLd
        data={[
          {
            '@type': 'VideoGame',
            name: g.name,
            ...(searchName(g.name) ? { alternateName: searchName(g.name) } : {}),
            url: abs(`/games/${g.id}`),
            ...(g.genre ? { genre: g.genre } : {}),
            ...(g.release_year ? { datePublished: String(g.release_year) } : {}),
            ...(g.platforms ? { gamePlatform: g.platforms.split(/,\s*/) } : {}),
            ...(g.cover_url ? { image: abs(mediaUrl(g.cover_url)) } : {}),
          },
          breadcrumbs([
            ['Games', '/games'],
            [g.name, `/games/${g.id}`],
          ]),
        ]}
      />
      <div className={'gbanwrap' + (g.cover_url ? ' hasart' : '')}>
      {g.cover_url ? <img className="gban-bg" src={mediaUrl(g.cover_url)} alt="" aria-hidden="true" fetchPriority="high" /> : null}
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
          <div className="gacts">
            {cont[0] ? (
              <Link className="btn pri" href={`/guides/${cont[0].g.id}#next`}>
                Continue the walkthrough · {cont[0].done}/{cont[0].total}
              </Link>
            ) : !user ? (
              <LocalContinueButton guides={localGuides} />
            ) : null}
            {my100 ? (
              <Link className={`btn ${cont[0] ? '' : 'pri'}`} href={`/play/${my100.id}`}>
                Continue your 100% playthrough
              </Link>
            ) : (
              <form action={startPlaythrough}>
                <input type="hidden" name="game" value={g.id} />
                <input type="hidden" name="type" value="complete" />
                <button className={`btn ${cont[0] ? '' : 'pri'}`} type="submit">
                  Start a 100% playthrough
                </button>
              </form>
            )}
            <Link className="btn" href={`/write?game=${g.id}`}>
              Write a full guide
            </Link>
            <Link className="btn" href={`/games/${g.id}/compendium`}>
              Collectibles &amp; compendium
            </Link>
            <Link className="btn" href={`/games/${g.id}/map`}>
              Interactive map
            </Link>
          </div>
        </div>
      </section>
      </div>

      <section className="wrap hub">
        <form className="hub-search" action="/search" role="search">
          <input type="hidden" name="game" value={g.id} />
          <input type="search" name="q" placeholder={`Search ${g.name}: items, steps, places…`} aria-label={`Search ${g.name}`} />
          <button className="btn" type="submit">
            Search
          </button>
        </form>
        <div className="hub-grid">
          <div className="hub-card">
            <h2>Your progress</h2>
            {user ? (
              <>
                {total ? (
                  <div className="prog">
                    <div className="bar">
                      <b style={{ width: `${pct}%` }} />
                    </div>
                    <span>
                      {comp.collected.length} of {total} collected · {pct}%
                    </span>
                  </div>
                ) : null}
                {cont.length ? (
                  <ul className="hub-cont">
                    {cont.map((c) => (
                      <li key={c.g.id}>
                        <Link href={`/guides/${c.g.id}#next`}>
                          <b>Continue: {c.next}</b>
                          <span className="mute small">
                            {c.g.title} · {c.done} of {c.total} steps
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mute small">Tick steps in a guide and you can pick up right where you stopped from here.</p>
                )}
              </>
            ) : (
              <LocalProgressCard gameId={g.id} guides={localGuides} entries={comp.entries} linked={comp.linked} />
            )}
          </div>
          <Link className="hub-card hub-map" href={`/games/${g.id}/map`}>
            {gmap ? <img src={mediaUrl(gmap.src)} alt="" loading="lazy" /> : null}
            <div className="hub-map-t">
              <h2>Interactive map</h2>
              <span className="small">{gmap ? `${pinned} location${pinned === 1 ? '' : 's'} pinned` : 'No map yet'}</span>
            </div>
          </Link>
          <Link className="hub-card hub-tro" href={`/games/${g.id}/trophies`}>
            <h2>🏆 Trophies</h2>
            <span className="small mute">
              {tro?.entries.length
                ? user
                  ? `${troGot} of ${tro.totals[''] || tro.entries.length} earned`
                  : `${tro.totals[''] || tro.entries.length} trophies, with how to get each one`
                : 'No trophy list yet. Start it from your PlayStation trophy screen.'}
            </span>
          </Link>
          <div className="hub-card">
            <h2>Latest additions</h2>
            {latest.length ? (
              <ul className="hub-latest">
                {latest.map((l) => (
                  <li key={l.href + l.at}>
                    <i style={{ background: l.color || 'var(--ink)' }} aria-hidden="true" />
                    <Link href={l.href}>{l.title}</Link>
                    <span className="mute small">{l.sub}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mute small">Nothing yet. New compendium entries and guide updates show up here.</p>
            )}
          </div>
        </div>
      </section>

      {comp.sections.length ? (
        <section className="wrap sec" style={{ paddingTop: 8 }}>
          <div className="sechead">
            <h2>Collectibles &amp; compendium</h2>
<span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Link className="btn" href={`/games/${g.id}/checklist`}>
                ☑ Checklists
              </Link>
            <Link className="btn" href={`/games/${g.id}/compendium`}>
              Open compendium{user ? ` · ${comp.collected.length}/${total}` : ''}
            </Link>
            </span>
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
              <h2>Collectibles &amp; compendium</h2>
              <p className="mute">No compendium yet. It is the checklist for everything there is to collect: hidden packages, weapons, vehicles, outfits, animals. Guides can then fill it in as readers tick steps.</p>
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
            <div className="empty">
              No guides for {g.name} yet. Be the first: 100%, lore, speedrun or anything in between.
              {all.length ? null : <GuideWant gameId={g.id} gameName={g.name} />}
            </div>
          )}
        </div>
      </section>
      <section className="wrap">
        <div className="contrib">
          <div>
            <h2>Write while you play</h2>
            <p className="mute">
              Play mode is a private draft built for your phone: tap to add a step, a mission, a missable or a screenshot as you go. Anything collectible goes into the{' '}
              {g.name} compendium at the same time, so the guide and the compendium fill up together. Publish when you are ready.
            </p>
            <form action={startPlaythrough} className="contrib-types">
              <input type="hidden" name="game" value={g.id} />
              {(
                [
                  ['complete', '100% walkthrough'],
                  ['story', 'Story only'],
                  ['speedrun', 'Speedrun'],
                  ['lore', 'Lore'],
                ] as const
              ).map(([t, label]) => (
                <button key={t} className="chip" type="submit" name="type" value={t}>
                  {label}
                </button>
              ))}
            </form>
          </div>
          {drafts?.length ? (
            <div className="mydrafts">
              <b>Your guides</b>
              {drafts.map((d) => (
                <Link key={d.id} href={`/play/${d.id}`}>
                  {d.title}{' '}
                  <span className="mute">
                    · {d.status === 'published' ? 'published' : 'draft'} · {d.check_count} step{d.check_count === 1 ? '' : 's'} · continue in Play mode
                  </span>
                </Link>
              ))}
            </div>
          ) : null}
        </div>
      </section>
    </>
  );
};

