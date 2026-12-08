'use client';
// Reader feedback, straight to Supabase (RLS decides who may do what; see migration 0700):
// comments on steps, corrections suggested to the author, and "It's there" / "Not there" votes.
import { supabaseBrowser } from '@/lib/supabase/client';

export type Vote = 1 | -1;
export type Tally = { ups: number; downs: number };
export type StepInfo = { comments: Record<string, number>; tally: Record<string, Tally>; mine: Record<string, Vote> };
export type Comment = { id: string; body: string; created_at: string; user_id: string; username: string };

const NEEDS_DB = 'The site database needs its latest update (migration 0700) first.';
const why = (m: string) => (/relation|schema cache|does not exist|function/i.test(m) ? NEEDS_DB : m);

/** Comment counts, vote totals and the reader's own votes for every step of one guide. Empty if the tables are missing. */
export async function loadStepInfo(guideId: string, userId?: string): Promise<StepInfo> {
  const sb = supabaseBrowser();
  const [c, t, m] = await Promise.all([
    sb.from('step_comments').select('check_id').eq('guide_id', guideId).limit(5000),
    sb.rpc('step_confirmations', { p_guide: guideId }),
    userId ? sb.from('confirmations').select('check_id,vote').eq('guide_id', guideId).eq('user_id', userId) : Promise.resolve({ data: [] }),
  ]);
  const info: StepInfo = { comments: {}, tally: {}, mine: {} };
  for (const r of (c.data || []) as { check_id: string }[]) info.comments[r.check_id] = (info.comments[r.check_id] || 0) + 1;
  for (const r of (t.data || []) as { check_id: string; ups: number; downs: number }[]) info.tally[r.check_id] = { ups: r.ups, downs: r.downs };
  for (const r of (m.data || []) as { check_id: string; vote: Vote }[]) info.mine[r.check_id] = r.vote;
  return info;
}

export async function loadComments(guideId: string, checkId: string): Promise<Comment[]> {
  const { data } = await supabaseBrowser()
    .from('step_comments')
    .select('id,body,created_at,user_id,author:profiles(username)')
    .eq('guide_id', guideId)
    .eq('check_id', checkId)
    .order('created_at')
    .limit(200);
  return ((data || []) as unknown as (Omit<Comment, 'username'> & { author: { username: string } | null })[]).map(({ author, ...r }) => ({ ...r, username: author?.username || 'deleted user' }));
}

export async function addComment(guideId: string, checkId: string, body: string): Promise<{ comment?: Comment; error?: string }> {
  const text = body.trim().slice(0, 1000);
  if (!text) return { error: 'Write something first.' };
  const { data, error } = await supabaseBrowser()
    .from('step_comments')
    .insert({ guide_id: guideId, check_id: checkId, body: text })
    .select('id,body,created_at,user_id,author:profiles(username)')
    .single();
  if (error) return { error: why(error.message) };
  const { author, ...r } = data as unknown as Omit<Comment, 'username'> & { author: { username: string } | null };
  return { comment: { ...r, username: author?.username || 'you' } };
}

export async function deleteComment(id: string): Promise<string> {
  const { error, count } = await supabaseBrowser().from('step_comments').delete({ count: 'exact' }).eq('id', id);
  if (error) return why(error.message);
  return count ? '' : 'Only the person who wrote it, or the guide’s author, can delete this.';
}

export async function suggest(guideId: string, checkId: string | null, stepText: string, body: string, proposed: string | null = null): Promise<string> {
  const text = body.trim().slice(0, 1000) || (proposed ? 'Suggested new wording' : '');
  if (!text) return 'Say what is wrong and what it should say.';
  const row = { guide_id: guideId, check_id: checkId, step_text: stepText.slice(0, 500), body: text };
  const sb = supabaseBrowser();
  let { error } = await sb.from('guide_suggestions').insert(proposed ? { ...row, proposed: proposed.slice(0, 500) } : row);
  // before migration 1500 there is no wording column: send the wording as the message
  if (error && proposed && /proposed/.test(error.message)) ({ error } = await sb.from('guide_suggestions').insert({ ...row, body: `${text}\n\nShould read: ${proposed}`.slice(0, 1000) }));
  return error ? why(error.message) : '';
}

/** Sets (or with 0 clears) the reader's vote on a step or a compendium entry. */
export async function setVote(target: { guideId: string; checkId: string } | { entryId: string }, vote: Vote | 0): Promise<string> {
  const sb = supabaseBrowser();
  const where = 'entryId' in target ? { entry_id: target.entryId } : { guide_id: target.guideId, check_id: target.checkId };
  if (!vote) {
    let q = sb.from('confirmations').delete();
    for (const [k, v] of Object.entries(where)) q = q.eq(k, v);
    const { error } = await q;
    return error ? why(error.message) : '';
  }
  const { error } = await sb.from('confirmations').upsert({ ...where, vote }, { onConflict: 'entryId' in target ? 'user_id,entry_id' : 'user_id,guide_id,check_id' });
  return error ? why(error.message) : '';
}

export async function loadEntryTally(gameId: string, entryId: string, userId?: string): Promise<{ tally: Tally; mine: Vote | 0 }> {
  const sb = supabaseBrowser();
  const [t, m] = await Promise.all([
    sb.rpc('entry_confirmations', { p_game: gameId }),
    userId ? sb.from('confirmations').select('vote').eq('entry_id', entryId).eq('user_id', userId).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const row = ((t.data || []) as { entry_id: string; ups: number; downs: number }[]).find((r) => r.entry_id === entryId);
  return { tally: { ups: row?.ups || 0, downs: row?.downs || 0 }, mine: ((m.data as { vote: Vote } | null)?.vote || 0) as Vote | 0 };
}

export const ago = (iso: string) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} d ago`;
  return new Date(iso).toLocaleDateString();
};
