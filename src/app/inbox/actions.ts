'use server';
import { guidePath } from '@/lib/guide-url';
import { refreshCached } from '@/lib/viewer';
import { pingSearch } from '@/lib/indexnow';
import { revalidatePath } from 'next/cache';
import { currentUser } from '@/lib/supabase/server';
import { guideStats, render } from '@/lib/format';
import type { GuideDoc } from '@/lib/types';

const STEP = /^(\s*[-*] \[(?: |x)\]\s+)(\?\s+)?(.+)$/i;
const TAGS = /@(pin|entry)\([\w-]+\)|@tag\([^(),@\n]{1,30}\)/g;

/**
 * The author applies a reader's new wording for a step: the step's text changes in the guide,
 * its links (@entry, @pin, @tag) stay, and readers' ticks and comments follow the step.
 */
export async function applySuggestion(id: string): Promise<{ error?: string }> {
  const { sb, user } = await currentUser();
  if (!user) return { error: 'Sign in first.' };
  const { data: s } = await sb.from('guide_suggestions').select('id,guide_id,check_id,proposed,status').eq('id', id).maybeSingle();
  if (!s?.proposed || !s.check_id) return { error: 'This correction has no new wording to apply.' };
  const { data: g } = await sb.from('guides').select('id,game_id,title,body,pins,images,map,author_id').eq('id', s.guide_id).maybeSingle();
  if (!g || g.author_id !== user.id) return { error: 'Only the guide’s author can apply corrections.' };

  const doc: GuideDoc = { id: g.id, game_id: g.game_id, title: g.title, body: g.body, pins: g.pins || [], images: g.images || {}, map: g.map };
  const before = render(doc);
  const k = before.checks.indexOf(s.check_id);
  if (k < 0) return { error: 'That step has changed since the reader wrote this. Edit it by hand in your guide.' };
  // steps are numbered in body order; find the k-th step line
  const lines = g.body.split('\n');
  const stepLines = lines.map((l: string, i: number) => (STEP.test(l) ? i : -1)).filter((i: number) => i >= 0);
  if (stepLines.length !== before.checks.length) return { error: 'Could not find that step safely. Edit it by hand in your guide.' };
  const at = stepLines[k];
  const m = lines[at].match(STEP)!;
  const tags = (m[3].match(TAGS) || []).join(' ');
  const text = String(s.proposed).replace(/\s+/g, ' ').replace(TAGS, '').trim();
  if (!text) return { error: 'The new wording is empty.' };
  lines[at] = `${m[1]}${m[2] || ''}${text}${tags ? ' ' + tags : ''}`;
  const next: GuideDoc = { ...doc, body: lines.join('\n') };
  const after = render(next);
  if (after.checks.length !== before.checks.length) return { error: 'Could not apply it safely. Edit it by hand in your guide.' };

  const { error } = await sb.from('guides').update({ body: next.body, ...guideStats(next) }).eq('id', g.id).eq('author_id', user.id);
  refreshCached(g.id);
  if (error) return { error: error.message };
  // the reworded step (and any later step whose numbering suffix shifted) gets a new id: move ticks across
  for (let i = 0; i < before.checks.length; i++) {
    if (before.checks[i] === after.checks[i]) continue;
    const r = await sb.rpc('rename_check', { p_guide: g.id, p_old: before.checks[i], p_new: after.checks[i] });
    if (r.error && !/rename_check|schema cache/.test(r.error.message)) return { error: 'The step changed, but moving readers’ ticks failed: ' + r.error.message };
  }
  await sb.from('guide_suggestions').update({ status: 'done', resolved_at: new Date().toISOString() }).eq('id', s.id);
  revalidatePath(`/guides/${g.id}`);
  revalidatePath('/inbox');
  pingSearch([guidePath(g)]);
  return {};
}
