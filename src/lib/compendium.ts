import type { SupabaseClient } from '@supabase/supabase-js';
import { COMP_COLORS, render } from './format';
import type { EntryInfo, GuideDoc } from './types';
import { applyCounts, cleanTotals, cleanWhere, entryFields, whereNum, type Totals } from './entries';

export type CompSection = { id: string; kind: 'items' | 'trophies'; name: string; position: number; color: string; mine: boolean; totals: Totals; entries: (EntryInfo & { mine: boolean })[] };
export type Link = { gid: string; title: string; cid: string; text: string };
export type CompData = {
  sections: CompSection[];
  entries: Record<string, EntryInfo>;
  linked: Record<string, Link[]>;
  /** keys of entries collected by this user, by a ticked linked step or by hand */
  collected: string[];
  /** entry keys ticked by hand */
  manual: string[];
  /** linked steps this user has ticked, as "guideId|checkId" */
  done: string[];
};

/** Loads a game's compendium plus, for a signed-in user, what they have collected. */
export async function loadCompendium(sb: SupabaseClient, gameId: string, userId?: string): Promise<CompData> {
  const [{ data: secs }, { data: ents }] = await Promise.all([
    sb.from('compendium_sections').select('*').eq('game_id', gameId).order('position').order('created_at'),
    sb.from('compendium_entries').select('*, by:profiles(username)').eq('game_id', gameId).order('created_at'),
  ]);
  const sections: CompSection[] = (secs || []).map((s, i) => ({ id: s.id, kind: s.kind === 'trophies' ? 'trophies' : 'items', name: s.name, position: s.position, color: COMP_COLORS[i % COMP_COLORS.length], mine: !!userId && s.created_by === userId, totals: cleanTotals(s.totals), entries: [] }));
  const byId = new Map(sections.map((s) => [s.id, s]));
  const entries: Record<string, EntryInfo> = {};
  const rows: (EntryInfo & { mine: boolean })[] = [];
  for (const e of ents || []) {
    const s = byId.get(e.section_id);
    if (!s) continue;
    rows.push({ id: e.id, key: e.key, name: e.name, category: e.category, location: cleanWhere(e.location), note: e.note, sectionId: s.id, sectionName: s.name, color: s.color, unverified: !!e.unverified, x: e.map_x ?? null, y: e.map_y ?? null, ...entryFields(e), ...(e.num == null && whereNum(e.location) ? { num: whereNum(e.location) } : {}), mine: !!userId && e.created_by === userId });
  }
  for (const info of applyCounts(rows, Object.fromEntries(sections.map((s) => [s.id, s.totals])))) {
    const { mine, ...plain } = info;
    entries[info.key] = plain;
    byId.get(info.sectionId)!.entries.push({ ...plain, mine });
  }
  // an empty category named like a sub-category elsewhere ("Watercraft" next to Vehicles › Watercraft) is a
  // leftover duplicate: only the person who made it still sees it, so they can delete it
  const subs = (s: CompSection) => new Set([...s.entries.map((e) => e.category), ...Object.keys(s.totals)].map((n) => n.trim().toLowerCase()).filter(Boolean));
  const dupe = (s: CompSection) => s.kind === 'items' && !s.entries.length && !s.mine && sections.some((o) => o !== s && subs(o).has(s.name.trim().toLowerCase()));
  for (let i = sections.length - 1; i >= 0; i--) if (dupe(sections[i])) sections.splice(i, 1);
  const linked: Record<string, Link[]> = {};
  if (!sections.length) return { sections, entries, linked, collected: [], manual: [], done: [] };

  const { data: guides } = await sb.from('guides').select('id,title,body,pins,images,map,game_id').eq('game_id', gameId).eq('status', 'published');
  for (const g of (guides || []) as GuideDoc[]) {
    if (!g.body.includes('@entry(')) continue;
    const r = render(g);
    for (const [key, cids] of Object.entries(r.entryChecks)) for (const cid of cids) (linked[key] ||= []).push({ gid: g.id, title: g.title, cid, text: r.checkText[cid] });
    // an item with no spot of its own takes the map pin of a step that names it ("Phoenix @entry(..) @pin(s3)")
    if (!g.map) {
      for (const [pid, cids] of Object.entries(r.pinChecks)) {
        const p = (g.pins || []).find((x) => x.id === pid && x.cat === 'step');
        if (!p) continue;
        for (const cid of cids)
          for (const key of r.checkEntries[cid] || []) {
            const e = entries[key];
            if (!e || e.x != null) continue;
            const spot = { x: p.x, y: p.y, pinFrom: g.id + '|' + pid };
            Object.assign(e, spot);
            const row = byId.get(e.sectionId)?.entries.find((x) => x.key === key);
            if (row) Object.assign(row, spot);
          }
      }
    }
  }
  if (!userId) return { sections, entries, linked, collected: [], manual: [], done: [] };

  const gids = [...new Set(Object.values(linked).flat().map((l) => l.gid))];
  const [{ data: prog }, { data: man }] = await Promise.all([
    gids.length ? sb.from('guide_progress').select('guide_id,check_id').eq('user_id', userId).in('guide_id', gids) : Promise.resolve({ data: [] as { guide_id: string; check_id: string }[] }),
    sb.from('compendium_progress').select('entry_id').eq('user_id', userId),
  ]);
  const done = new Set((prog || []).map((p) => p.guide_id + '|' + p.check_id));
  const manIds = new Set((man || []).map((m) => m.entry_id));
  const manual = Object.values(entries).filter((e) => manIds.has(e.id)).map((e) => e.key);
  const collected = Object.keys(entries).filter((k) => manual.includes(k) || (linked[k] || []).some((l) => done.has(l.gid + '|' + l.cid)));
  return { sections, entries, linked, collected, manual, done: [...done] };
}

/**
 * Collect or un-collect an entry for the signed-in user. Collecting ticks every guide step
 * that logs it (or records a manual tick when no step does); un-collecting clears both.
 */
export async function toggleEntry(sb: SupabaseClient, data: Pick<CompData, 'entries' | 'linked'>, key: string, on: boolean) {
  const e = data.entries[key];
  const links = data.linked[key] || [];
  if (on) {
    if (links.length) {
      const { error } = await sb.from('guide_progress').upsert(links.map((l) => ({ guide_id: l.gid, check_id: l.cid })), { onConflict: 'user_id,guide_id,check_id', ignoreDuplicates: true });
      if (error) throw error;
    } else {
      const { error } = await sb.from('compendium_progress').upsert({ entry_id: e.id }, { onConflict: 'user_id,entry_id', ignoreDuplicates: true });
      if (error) throw error;
    }
  } else {
    const { error } = await sb.from('compendium_progress').delete().eq('entry_id', e.id);
    if (error) throw error;
    for (const l of links) {
      const r = await sb.from('guide_progress').delete().eq('guide_id', l.gid).eq('check_id', l.cid);
      if (r.error) throw r.error;
    }
  }
}
