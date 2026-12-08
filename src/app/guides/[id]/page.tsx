import { abs, bothNames, breadcrumbs, searchName } from '@/lib/seo';
import JsonLd from '@/components/JsonLd';
import { TYPES } from '@/lib/format';
import { missions } from '@/lib/missions';
import { toGameMap } from '@/lib/gamemap';
import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { currentUser, supabaseServer } from '@/lib/supabase/server';
import { loadCompendium } from '@/lib/compendium';
import GuideReader from './GuideReader';
import type { GuideDoc, GuideType } from '@/lib/types';

const isUuid = (s: string) => /^[0-9a-f-]{36}$/i.test(s);

export async function generateMetadata(props: PageProps<'/guides/[id]'>): Promise<Metadata> {
  const { id } = await props.params;
  if (!isUuid(id)) return { title: 'Guide not found' };
  const sb = await supabaseServer();
  const { data } = await sb.from('guides').select('title,summary,type,check_count,section_count,pin_count,game:games(name)').eq('id', id).maybeSingle();
  if (!data) return { title: 'Guide not found' };
  const game = (data.game as unknown as { name: string } | null)?.name || '';
  const s = game ? searchName(game) : null;
  // "Grand Theft Auto VI 100% walkthrough" → "GTA 6 100% walkthrough", the way people search
  const title = s && data.title.includes(game) ? data.title.replace(game, s) : data.title;
  const facts = [`${data.check_count} steps`, data.section_count > 1 ? `${data.section_count} missions` : '', data.pin_count ? 'map pins' : ''].filter(Boolean).join(', ');
  return {
    title: `${title}: checklist & map`,
    description: (data.summary || `${TYPES[data.type as GuideType]?.label || 'Full'} guide for ${game ? bothNames(game) : 'this game'}, step by step (${facts}). Tick steps as you play and pick up where you left off.`).slice(0, 300),
    alternates: { canonical: `/guides/${id}` },
  };
}

export default async function GuidePage(props: PageProps<'/guides/[id]'>) {
  const { id } = await props.params;
  if (!isUuid(id)) notFound();
  const { sb, user } = await currentUser();
  const { data: g } = await sb
    .from('guides')
    .select('*,author:profiles(username),game:games(id,name)')
    .eq('id', id)
    .maybeSingle();
  if (!g) notFound();
  const [comp, prog, vote, { data: gm }] = await Promise.all([
    loadCompendium(sb, g.game_id, user?.id),
    user ? sb.from('guide_progress').select('check_id').eq('guide_id', id).eq('user_id', user.id) : Promise.resolve({ data: null }),
    user ? sb.from('guide_votes').select('guide_id').eq('guide_id', id).eq('user_id', user.id).maybeSingle() : Promise.resolve({ data: null }),
    sb.from('game_maps').select('*').eq('game_id', g.game_id).maybeSingle(),
  ]);
  const author = (g.author as unknown as { username: string } | null)?.username || g.author_name || 'deleted user';
  const game = g.game as unknown as { id: string; name: string };
  const parts = missions(g.body);
  const links = parts.map((m) => (
    <Link key={m.slug} href={`/guides/${g.id}/m/${m.slug}`}>
      {m.title}
    </Link>
  ));
  const doc: GuideDoc = { id: g.id, game_id: g.game_id, title: g.title, body: g.body, pins: g.pins || [], images: g.images || {}, map: g.map };
  return (
    <>
      {g.status === 'published' ? (
        <JsonLd
          data={[
            {
              '@type': 'Article',
              headline: g.title,
              ...(g.summary ? { description: g.summary } : {}),
              url: abs(`/guides/${g.id}`),
              datePublished: g.created_at,
              dateModified: g.updated_at,
              image: abs(`/guides/${g.id}/opengraph-image`),
              author: (g.author as unknown as { username: string } | null)
                ? { '@type': 'Person', name: author, url: abs(`/u/${encodeURIComponent(author)}`) }
                : { '@type': 'Person', name: author },
              publisher: { '@type': 'Organization', name: 'HundroRun', url: abs('/') },
              about: { '@type': 'VideoGame', name: game.name, url: abs(`/games/${game.id}`) },
            },
            breadcrumbs([
              [game.name, `/games/${game.id}`],
              [g.title, `/guides/${g.id}`],
            ]),
          ]}
        />
      ) : null}
      {g.status === 'draft' ? (
        <div className="draftbar">
          <div className="wrap">
            <b>Draft.</b> Only you can see this guide. <Link href={`/play/${g.id}`}>Continue in Play mode</Link>
          </div>
        </div>
      ) : user && g.author_id === user.id ? (
        <div className="draftbar mine">
          <div className="wrap">
            <span>
              <b>Your guide.</b> Readers see changes as soon as you make them.
            </span>
            <Link className="btn sm pri" href={`/play/${g.id}`}>
              Continue in Play mode
            </Link>
          </div>
        </div>
      ) : null}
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
      />
      {g.status === 'published' && parts.length > 1 ? (
        <nav className="wrap mlinksbox" aria-label="Each part on its own page">
          {g.spoiler_free ? (
            <details>
              <summary>
                <b>Each part on its own page</b> <span className="mute small">(shows every mission name)</span>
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
    </>
  );
}
