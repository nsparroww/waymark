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
  const { data } = await sb.from('guides').select('title,summary').eq('id', id).maybeSingle();
  return data ? { title: data.title, description: data.summary || undefined } : { title: 'Guide not found' };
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
