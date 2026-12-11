import { abs, bothNames, breadcrumbs, searchName } from '@/lib/seo';
import { partName, partPlural } from '@/lib/setup';
import JsonLd from '@/components/JsonLd';
import { TYPES } from '@/lib/format';
import { missions } from '@/lib/missions';
import { toGameMap } from '@/lib/gamemap';
import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { guideIdFrom, guideKey, guidePath } from '@/lib/guide-url';
import { query, type Viewer } from '@/lib/viewer';
import { loadCompendium } from '@/lib/compendium';
import GuideReader from './GuideReader';
import { AuthorBox } from '@/components/AuthorLinks';
import PostUpdate from '@/components/PostUpdate';
import Published from '@/components/Published';
import DeleteGuideButton from '@/components/DeleteGuideButton';
import { withinDays } from '@/lib/format';
import type { GuideDoc, GuideType } from '@/lib/types';


export const guideMetadata = (v: Viewer) => async (props: PageProps<'/guides/[id]'>): Promise<Metadata> => {
  const sp = await query(v, props.searchParams);
  const num = (x: unknown) => (typeof x === 'string' && /^\d{1,3}$/.test(x) ? x : '');
  const prog = num(sp.p) ? `p=${num(sp.p)}${num(sp.t) ? `&t=${num(sp.t)}` : ''}` : '';
  const sb = await v.db();
  const id = await guideIdFrom(sb, (await props.params).id);
  if (!id) return { title: 'Guide not found' };
  const { data } = await sb.from('guides').select('*,game:games(name)').eq('id', id).maybeSingle();
  if (!data) return { title: 'Guide not found' };
  const game = (data.game as unknown as { name: string } | null)?.name || '';
  const s = game ? searchName(game) : null;
  // "Grand Theft Auto VI 100% walkthrough" → "GTA 6 100% walkthrough", the way people search
  const title = s && data.title.includes(game) ? data.title.replace(game, s) : data.title;
  const facts = [`${data.check_count} steps`, data.section_count > 1 ? `${data.section_count} ${partPlural(data.setup).toLowerCase()}` : '', data.pin_count ? 'map pins' : ''].filter(Boolean).join(', ');
  return {
    title: `${title}: checklist & map`,
    description: (data.summary || `${TYPES[data.type as GuideType]?.label || 'Full'} guide for ${game ? bothNames(game) : 'this game'}, step by step (${facts}). Tick steps as you play and pick up where you left off.`).slice(0, 300),
    alternates: { canonical: guidePath(data), types: { 'application/rss+xml': [{ url: `/guides/${id}/feed.xml`, title: `${data.title} · updates` }], ...(data.status === 'published' ? { 'text/markdown': [{ url: `/guides/${id}/guide.md`, title: `${data.title} (plain text)` }] } : {}) } },
    // drafts and hidden guides stay out of search results
    ...(data.status !== 'published' ? { robots: { index: false, follow: false } } : {}),
    // a "share my progress" link (?p=40&t=12) previews as a progress card
    ...(prog ? { openGraph: { images: [{ url: `/guides/${id}/card?${prog}`, width: 1200, height: 630 }] }, twitter: { card: 'summary_large_image', images: [`/guides/${id}/card?${prog}`] } } : {}),
  };
};


export const guidePage = (v: Viewer) =>
  async function GuidePage(props: PageProps<'/guides/[id]'>) {
  const param = (await props.params).id;
  const { sb, user } = await v.who();
  const id = await guideIdFrom(sb, param);
  if (!id) notFound();
  const { data: g } = await sb
    .from('guides')
    .select('*,author:profiles(username),game:games(id,name)')
    .eq('id', id)
    .maybeSingle();
  if (!g) notFound();
  // old /guides/<id> links and renamed guides land on the current readable address (a share link keeps its ?p= progress)
  if (param !== guideKey(g)) {
    const keep = new URLSearchParams(Object.entries(await query(v, props.searchParams)).flatMap(([k, x]) => (typeof x === 'string' ? [[k, x]] : [])));
    permanentRedirect(guidePath(g) + (keep.size ? `?${keep}` : ''));
  }
  const mine = !!user && g.author_id === user.id;
  const [comp, prog, vote, { data: gm }, { data: news }, fc] = await Promise.all([
    loadCompendium(sb, g.game_id, user?.id),
    user ? sb.from('guide_progress').select('check_id').eq('guide_id', id).eq('user_id', user.id) : Promise.resolve({ data: null }),
    user ? sb.from('guide_votes').select('guide_id').eq('guide_id', id).eq('user_id', user.id).maybeSingle() : Promise.resolve({ data: null }),
    sb.from('game_maps').select('*').eq('game_id', g.game_id).maybeSingle(),
    // the author's latest "what's new" note (none before migration 1500)
    sb.from('guide_updates').select('note,step_total,created_at').eq('guide_id', id).order('created_at', { ascending: false }).limit(1).maybeSingle(),
    mine ? sb.rpc('follower_count', { p_author: g.author_id }) : Promise.resolve({ data: 0 }),
  ]);
  // the author's tip link (none before migration 1500)
  const { data: tp } = g.author_id ? await sb.from('profiles').select('tip_url').eq('id', g.author_id).maybeSingle() : { data: null };
  const tipUrl = (tp?.tip_url as string | null) || null;
  // the writer's bio and links for the box under the guide (none before the writer profiles migration)
  const { data: about } = g.author_id ? await sb.from('profiles').select('bio,links').eq('id', g.author_id).maybeSingle() : { data: null };
  const aboutBio = (about?.bio as string | null)?.trim() || null;
  const aboutLinks = ((about?.links as string[] | null) || []).filter(Boolean);
  const freshNews = news && withinDays(news.created_at, 45) ? news : null;
  const author = (g.author as unknown as { username: string } | null)?.username || g.author_name || 'deleted user';
  const game = g.game as unknown as { id: string; name: string };
  const parts = missions(g.body);
  const links = parts.map((m) => (
    <Link key={m.slug} href={`${guidePath(g)}/m/${m.slug}`}>
      {m.title}
    </Link>
  ));
  const doc: GuideDoc = { id: g.id, game_id: g.game_id, title: g.title, body: g.body, pins: g.pins || [], images: g.images || {}, map: g.map, setup: g.setup || {} };
  return (
    <>
      {g.status === 'published' ? (
        <JsonLd
          data={[
            {
              '@type': 'Article',
              headline: g.title,
              ...(g.summary ? { description: g.summary } : {}),
              url: abs(guidePath(g)),
              datePublished: g.created_at,
              dateModified: g.updated_at,
              image: abs(`/guides/${g.id}/opengraph-image`),
              author: (g.author as unknown as { username: string } | null)
                ? { '@type': 'Person', name: author, url: abs(`/u/${encodeURIComponent(author)}`), ...(aboutLinks.length ? { sameAs: aboutLinks } : {}) }
                : { '@type': 'Person', name: author },
              publisher: { '@type': 'Organization', name: 'HundroRun', url: abs('/') },
              about: { '@type': 'VideoGame', name: game.name, url: abs(`/games/${game.id}`) },
            },
            breadcrumbs([
              [game.name, `/games/${game.id}`],
              [g.title, guidePath(g)],
            ]),
          ]}
        />
      ) : null}
      {g.status === 'draft' ? (
        <div className="draftbar">
          <div className="wrap draftbar-row">
            <span>
              <b>Draft.</b> Only you can see this guide. <Link href={`/play/${g.id}`}>Continue in Play mode</Link>
            </span>
            <span className="draftbar-b">
              <DeleteGuideButton id={g.id} title={g.title} gameId={g.game_id} published={false} />
            </span>
          </div>
        </div>
      ) : mine ? (
        <div className="draftbar mine">
          <div className="wrap">
            <span>
              <b>Your guide.</b> Readers see changes as soon as you make them.
            </span>
            <span className="draftbar-b">
              {g.status === 'published' ? <PostUpdate guideId={g.id} steps={g.check_count || 0} lastTotal={news ? news.step_total : null} followers={(fc.data as number) || 0} /> : null}
              <Link className="btn sm pri" href={`/play/${g.id}`}>
                Continue in Play mode
              </Link>
              {g.status === 'published' && (g.author as unknown as { username: string } | null) ? (
                <Link className="btn sm" href={`/u/${encodeURIComponent(author)}#badges`}>
                  Badge for your channel
                </Link>
              ) : null}
              <DeleteGuideButton id={g.id} title={g.title} gameId={g.game_id} published={g.status === 'published'} />
            </span>
          </div>
        </div>
      ) : null}
      {mine && g.status === 'published' ? <Published title={g.title} path={guidePath(g)} author={author} steps={g.check_count || 0} sections={g.section_count || 0} /> : null}
      <GuideReader
      guide={doc}
      meta={{ type: g.type as GuideType, version: g.version, updated_at: g.updated_at, like_count: g.like_count, author, authorId: (g.author as unknown as { username: string } | null) ? g.author_id : null, isMine: !!user && g.author_id === user.id }}
      game={game}
      comp={comp}
      initialProgress={user ? (prog.data || []).map((r) => r.check_id) : null}
      initialLiked={!!vote.data}
      userId={user?.id}
      published={g.status === 'published'}
      gameMap={toGameMap(gm)}
      spoilerFree={!!g.spoiler_free}
      tipUrl={g.status === 'published' ? tipUrl : null}
      news={freshNews ? { note: freshNews.note, created_at: freshNews.created_at } : null}
      />
      {g.status === 'published' && parts.length > 1 ? (
        <nav className="wrap mlinksbox" aria-label="Each part on its own page">
          {g.spoiler_free ? (
            <details>
              <summary>
                <b>Each part on its own page</b> <span className="mute small">(shows every {partName(g.setup).toLowerCase()} name)</span>
              </summary>
              <div className="mlinks">{links}</div>
            </details>
          ) : (
            <>
              <b>Each part on its own page</b>
              <div className="mlinks">{links}</div>
            </>
          )}
        </nav>
      ) : null}
      {g.status === 'published' && (g.author as unknown as { username: string } | null) ? <AuthorBox name={author} bio={aboutBio} links={aboutLinks} /> : null}
    </>
  );
};

