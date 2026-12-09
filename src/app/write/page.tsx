import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/supabase/server';
import { canReview } from '@/lib/review';
import Editor, { type Draft } from './Editor';

export const metadata: Metadata = { title: 'Write a guide' };

export default async function WritePage(props: PageProps<'/write'>) {
  const sp = await props.searchParams;
  const edit = typeof sp.edit === 'string' ? sp.edit : undefined;
  const fork = typeof sp.fork === 'string' ? sp.fork : undefined;
  const gameParam = typeof sp.game === 'string' ? sp.game : undefined;
  const { sb, user } = await currentUser();
  if (!user) {
    const q = new URLSearchParams(Object.entries({ edit, fork, game: gameParam }).filter(([, v]) => v) as [string, string][]).toString();
    redirect(`/login?next=${encodeURIComponent('/write' + (q ? '?' + q : ''))}`);
  }
  const [{ data: rows }, { data: counts }] = await Promise.all([
    sb.from('games').select('id,name,cover_url').order('name').limit(5000),
    sb.from('guides').select('game_id').eq('status', 'published').limit(10000),
  ]);
  const per = new Map<string, number>();
  for (const c of counts || []) per.set(c.game_id, (per.get(c.game_id) || 0) + 1);
  const games = (rows || []).map((g) => ({ ...g, guides: per.get(g.id) || 0 }));

  let initial: Draft | null = null;
  let mode: 'new' | 'edit' | 'fork' = 'new';
  const src = edit || fork;
  if (src && /^[0-9a-f-]{36}$/i.test(src)) {
    const { data: g } = await sb.from('guides').select('id,game_id,type,title,summary,body,pins,images,map,author_id').eq('id', src).maybeSingle();
    if (g && (!edit || g.author_id === user.id)) {
      mode = edit ? 'edit' : 'fork';
      initial = { game: g.game_id, newGame: '', type: g.type, title: g.title, summary: g.summary, body: g.body, pins: g.pins || [], images: g.images || {}, map: g.map };
    }
  }
  return <Editor games={games || []} userId={user.id} paid={await canReview(sb, user.id)} initial={initial} mode={mode} editId={mode === 'edit' ? edit : undefined} forkTitle={mode === 'fork' ? initial?.title : undefined} gameParam={gameParam} />;
}
