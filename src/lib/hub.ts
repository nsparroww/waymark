import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { render } from './format';
import { GUIDE_LIST } from './queries';
import type { GuideDoc, GuideListItem } from './types';
import { guidePath } from '@/lib/guide-url';

export type Continue = { g: GuideListItem; done: number; total: number; next?: string; nextId?: string; last: string };

/** Guides the user has started and not finished, most recently ticked first, with the next step to do. */
export async function continueReading(sb: SupabaseClient, userId: string | undefined, prog: Map<string, { done: number; last: string }>, opts: { game?: string; limit?: number } = {}): Promise<Continue[]> {
  if (!userId || !prog.size) return [];
  let q = sb.from('guides').select(GUIDE_LIST + ',body,pins,images,map,game_id').in('id', [...prog.keys()]);
  if (opts.game) q = q.eq('game_id', opts.game);
  const { data } = await q;
  const rows = (data || []) as unknown as (GuideListItem & GuideDoc)[];
  if (!rows.length) return [];
  const { data: mine } = await sb.from('guide_progress').select('guide_id,check_id').eq('user_id', userId).in('guide_id', rows.map((r) => r.id));
  const doneSet = new Set((mine || []).map((r) => r.guide_id + '|' + r.check_id));
  return rows
    .map((g) => {
      const r = render(g);
      const done = r.checks.filter((c) => doneSet.has(g.id + '|' + c)).length;
      const nextId = r.checks.find((c) => !doneSet.has(g.id + '|' + c));
      return { g, done, total: r.checks.length, next: nextId ? r.checkText[nextId] : undefined, nextId, last: prog.get(g.id)?.last || '' };
    })
    .filter((x) => x.done > 0 && x.nextId)
    .sort((a, b) => b.last.localeCompare(a.last))
    .slice(0, opts.limit ?? 3);
}

export type Latest = { kind: 'entry' | 'guide'; at: string; title: string; href: string; sub: string; color?: string };

/** The newest compendium entries and guide updates for a game, mixed by date. */
export async function latestForGame(sb: SupabaseClient, gameId: string, sections: { id: string; name: string; color: string }[], limit = 8): Promise<Latest[]> {
  const [{ data: ents }, { data: gs }] = await Promise.all([
    sb.from('compendium_entries').select('key,name,section_id,created_at').eq('game_id', gameId).order('created_at', { ascending: false }).limit(limit),
    sb.from('guides').select('id,title,updated_at,version').eq('game_id', gameId).eq('status', 'published').order('updated_at', { ascending: false }).limit(4),
  ]);
  const sec = new Map(sections.map((s) => [s.id, s]));
  const out: Latest[] = [
    ...(ents || []).map((e) => ({ kind: 'entry' as const, at: e.created_at, title: e.name, href: `/games/${gameId}/compendium/${e.key}`, sub: `Added to ${sec.get(e.section_id)?.name || 'the compendium'}`, color: sec.get(e.section_id)?.color })),
    ...(gs || []).map((g) => ({ kind: 'guide' as const, at: g.updated_at, title: g.title, href: guidePath(g), sub: g.version > 1 ? `Guide updated · v${g.version}` : 'Guide published' })),
  ];
  return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}
