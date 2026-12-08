import type { SupabaseClient } from '@supabase/supabase-js';

export type FollowUpdate = { id: string; title: string; game: string; gameId: string; author: string; updated_at: string; checks: number };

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
  const updates = (gs || [])
    .filter((g) => g.updated_at > (seen.get(g.author_id as string) || ''))
    .map((g) => ({
      id: g.id as string,
      title: g.title as string,
      game: (g.game as unknown as { name: string } | null)?.name || '',
      gameId: g.game_id as string,
      author: (g.author as unknown as { username: string } | null)?.username || '',
      updated_at: g.updated_at as string,
      checks: (g.check_count as number) || 0,
    }));
  return { updates, following: f.length };
}
