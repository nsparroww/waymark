import type { SupabaseClient } from '@supabase/supabase-js';

export type FollowUpdate = { id: string; title: string; game: string; gameId: string; author: string; updated_at: string; checks: number; notes: { note: string; at: string; added: number | null }[] };

/** Published guides by authors this user follows, changed since the user last looked. Empty before migration 1000. */
export async function followUpdates(sb: SupabaseClient, userId: string): Promise<{ updates: FollowUpdate[]; following: number }> {
  const { data: f, error } = await sb.from('follows').select('author_id,seen_at').eq('user_id', userId).limit(500);
  if (error || !f?.length) return { updates: [], following: 0 };
  const seen = new Map(f.map((x) => [x.author_id as string, x.seen_at as string]));
  const oldest = [...seen.values()].sort()[0];
  const { data: gs } = await sb
    .from('guides')
    .select('id,title,updated_at,check_count,author_id,game_id,author:profiles(username),game:games(name)')
    .eq('status', 'published')
    .in('author_id', [...seen.keys()])
    .gt('updated_at', oldest)
    .order('updated_at', { ascending: false })
    .limit(100);
  // the authors' "what's new" notes since the follower last looked (none before migration 1500)
  const { data: ns } = await sb
    .from('guide_updates')
    .select('guide_id,note,step_total,created_at,guide:guides!inner(id,title,updated_at,check_count,author_id,game_id,status,author:profiles(username),game:games(name))')
    .eq('guide.status', 'published')
    .in('guide.author_id', [...seen.keys()])
    .gt('created_at', oldest)
    .order('created_at', { ascending: true })
    .limit(300);
  const notes = new Map<string, { note: string; at: string; added: number | null }[]>();
  const all = new Map((gs || []).map((g) => [g.id as string, g]));
  const prev = new Map<string, number>();
  for (const n of (ns || []) as Record<string, unknown>[]) {
    const g = n.guide as Record<string, unknown>;
    if ((n.created_at as string) <= (seen.get(g.author_id as string) || '')) {
      prev.set(n.guide_id as string, n.step_total as number);
      continue;
    }
    const p = prev.get(n.guide_id as string);
    (notes.get(n.guide_id as string) || notes.set(n.guide_id as string, []).get(n.guide_id as string)!).unshift({ note: n.note as string, at: n.created_at as string, added: p == null ? null : (n.step_total as number) - p });
    prev.set(n.guide_id as string, n.step_total as number);
    if (!all.has(g.id as string)) all.set(g.id as string, g as never);
  }
  const updates = [...all.values()]
    .filter((g) => notes.has(g.id as string) || g.updated_at > (seen.get(g.author_id as string) || ''))
    .sort((a, b) => ((notes.get(b.id as string)?.[0]?.at || b.updated_at) > (notes.get(a.id as string)?.[0]?.at || a.updated_at) ? 1 : -1))
    .map((g) => ({
      id: g.id as string,
      title: g.title as string,
      game: (g.game as unknown as { name: string } | null)?.name || '',
      gameId: g.game_id as string,
      author: (g.author as unknown as { username: string } | null)?.username || '',
      updated_at: g.updated_at as string,
      checks: (g.check_count as number) || 0,
      notes: notes.get(g.id as string) || [],
    }));
  return { updates, following: f.length };
}
