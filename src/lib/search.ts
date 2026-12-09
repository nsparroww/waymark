import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { render } from './format';
import { cleanWhere } from './entries';
import type { GuideDoc } from './types';

export type SearchResult = {
  games: { id: string; name: string; series: string | null }[];
  guides: { id: string; title: string; game: string; gameId: string }[];
  steps: { gid: string; guide: string; cid: string; text: string; section: string; game: string }[];
  entries: { key: string; name: string; gameId: string; game: string; section: string; sub: string; where: string; onMap: boolean }[];
};

const clean = (q: string) => q.replace(/[%,()*\\"]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);

/** Searches games, guides, every guide step and every compendium entry (with its map pin). */
export async function searchAll(sb: SupabaseClient, raw: string, gameId?: string): Promise<SearchResult & { q: string }> {
  const q = clean(raw);
  const empty = { q, games: [], guides: [], steps: [], entries: [] };
  if (q.length < 2) return empty;
  const like = `%${q}%`;
  const words = q.toLowerCase().split(' ');
  const hit = (t: string) => {
    const s = t.toLowerCase();
    return words.every((w) => s.includes(w));
  };

  let gq = sb.from('games').select('id,name,series').ilike('name', like).order('name').limit(8);
  let guq = sb.from('guides').select('id,title,body,pins,images,map,game_id,game:games(name)').eq('status', 'published').limit(300);
  let eq = sb.from('compendium_entries').select('key,name,category,location,note,details,map_x,game_id,section_id').or(`name.ilike.${like},location.ilike.${like},note.ilike.${like},category.ilike.${like}`).limit(60);
  if (gameId) {
    gq = gq.eq('id', gameId);
    guq = guq.eq('game_id', gameId);
    eq = eq.eq('game_id', gameId);
  }
  const [{ data: games }, { data: guides }, { data: ents }] = await Promise.all([gameId ? Promise.resolve({ data: [] }) : gq, guq, eq]);

  const gameName = (g: { game?: unknown }) => (g.game as { name: string } | null)?.name || '';
  const out: SearchResult = { games: (games || []) as SearchResult['games'], guides: [], steps: [], entries: [] };
  for (const g of (guides || []) as (GuideDoc & { game?: unknown })[]) {
    if (hit(g.title)) out.guides.push({ id: g.id, title: g.title, game: gameName(g), gameId: g.game_id });
    if (out.steps.length >= 40 || !hit(g.body)) continue;
    const r = render(g);
    const secOf: Record<string, string> = {};
    const titles = Object.fromEntries(r.toc.map((t) => [t.id, t.text]));
    for (const [sid, cids] of Object.entries(r.sec)) for (const c of cids) secOf[c] = titles[sid] || '';
    for (const cid of r.checks) {
      const text = r.checkText[cid];
      if (hit(text) && out.steps.length < 40) out.steps.push({ gid: g.id, guide: g.title, cid, text, section: secOf[cid] || '', game: gameName(g) });
    }
  }

  const rows = ents || [];
  if (rows.length) {
    const [{ data: secs }, { data: gs }] = await Promise.all([
      sb.from('compendium_sections').select('id,name').in('id', [...new Set(rows.map((e) => e.section_id))]),
      sb.from('games').select('id,name').in('id', [...new Set(rows.map((e) => e.game_id))]),
    ]);
    const sec = new Map((secs || []).map((s) => [s.id, s.name]));
    const gn = new Map((gs || []).map((g) => [g.id, g.name]));
    out.entries = rows.map((e) => ({ key: e.key, name: e.name, gameId: e.game_id, game: gn.get(e.game_id) || '', section: sec.get(e.section_id) || '', sub: e.category || '', where: cleanWhere(e.location), onMap: e.map_x != null }));
  }
  return { q, ...out };
}
