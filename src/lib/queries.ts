import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { GuideListItem, GuideType } from './types';
import { TYPES } from './format';
import { expandQuery, matchesAny } from './aliases';

export const GUIDE_LIST =
  'id,title,type,summary,like_count,updated_at,version,check_count,section_count,pin_count,has_splits,author_name,author:profiles(username),game:games(id,name,art,cover_url)';

export const isType = (t: unknown): t is GuideType => typeof t === 'string' && t in TYPES;
const clean = (q: string) => q.replace(/[%,()*\\]/g, ' ').trim().slice(0, 80);

/** Ids of games whose name matches a query, short names included ("gta 6", "botw"), best first. */
export async function matchGameIds(sb: SupabaseClient, raw: string): Promise<string[]> {
  const q = clean(raw);
  if (!q) return [];
  const { data } = await sb.from('games').select('id,name,series').order('name').limit(2000);
  const qs = expandQuery(q, data || []);
  return (data || []).filter((g) => matchesAny(g.name, qs)).map((g) => g.id);
}

export async function listGuides(
  sb: SupabaseClient,
  o: { game?: string; type?: string; sort?: string; q?: string; limit?: number },
): Promise<GuideListItem[]> {
  let query = sb.from('guides').select(GUIDE_LIST).eq('status', 'published');
  if (o.game) query = query.eq('game_id', o.game);
  if (isType(o.type)) query = query.eq('type', o.type);
  const q = clean(o.q || '');
  if (q) {
    const ids = (await matchGameIds(sb, q)).slice(0, 50);
    query = query.or(`title.ilike.%${q}%${ids.length ? `,game_id.in.(${ids.join(',')})` : ''}`);
  }
  query = o.sort === 'new' ? query.order('updated_at', { ascending: false }) : query.order('like_count', { ascending: false }).order('updated_at', { ascending: false });
  const { data } = await query.limit(o.limit ?? 50);
  return (data || []) as unknown as GuideListItem[];
}

/** For a signed-in user: guide id → number of ticked steps, and when they last ticked one. */
export async function myProgress(sb: SupabaseClient, userId: string | undefined) {
  const out = new Map<string, { done: number; last: string }>();
  if (!userId) return out;
  const { data } = await sb.from('guide_progress').select('guide_id,done_at').eq('user_id', userId).limit(5000);
  for (const r of data || []) {
    const cur = out.get(r.guide_id) || { done: 0, last: '' };
    cur.done++;
    if (r.done_at > cur.last) cur.last = r.done_at;
    out.set(r.guide_id, cur);
  }
  return out;
}
