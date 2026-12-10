import type { MetadataRoute } from 'next';
import { anonDb, SITE } from '@/lib/site';
import { missions } from '@/lib/missions';
import { guidePath } from '@/lib/guide-url';

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // a build without database settings (or a database hiccup) still gets the fixed pages
  try {
    return await full();
  } catch {
    return [{ url: SITE + '/' }, { url: SITE + '/games' }, { url: SITE + '/requests' }];
  }
}

async function full(): Promise<MetadataRoute.Sitemap> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) throw new Error('no database settings');
  const db = anonDb();
  const [{ data: games }, { data: guides }, { data: entries }, { data: maps }] = await Promise.all([
    db.from('games').select('id,created_at').limit(5000),
    db.from('guides').select('id,title,body,updated_at,game_id,author:profiles(username)').eq('status', 'published').order('updated_at', { ascending: false }).limit(3000),
    db.from('compendium_entries').select('key,game_id,created_at').limit(20000),
    db.from('game_maps').select('game_id').limit(5000),
  ]);
  // one checklist page per category and sub-category: "all 53 guns" searches
  const { data: cats } = await db.from('compendium_entries').select('game_id,section_id,category').limit(20000);
  // trophy lists (an error before migration 1500 just means none)
  const { data: tsecs } = await db.from('compendium_sections').select('id,game_id').eq('kind', 'trophies').limit(5000);
  const troSecs = new Set((tsecs || []).map((t) => t.id as string));
  const withTrophies = new Set((tsecs || []).map((t) => t.game_id as string));
  const lists = new Set<string>();
  for (const c of cats || []) {
    if (troSecs.has(c.section_id)) continue;
    lists.add(`/games/${c.game_id}/checklist?section=${c.section_id}`);
    if (c.category?.trim()) lists.add(`/games/${c.game_id}/checklist?section=${c.section_id}&sub=${encodeURIComponent(c.category.trim())}`);
  }
  const url = (p: string, lastModified?: string, priority?: number): MetadataRoute.Sitemap[number] => ({ url: SITE + p, ...(lastModified ? { lastModified: new Date(lastModified).toISOString().slice(0, 19) + 'Z' } : {}), ...(priority ? { priority } : {}) });
  const withMap = new Set((maps || []).map((m) => m.game_id));
  const withEntries = new Set((entries || []).map((e) => e.game_id));
  const authors = new Set<string>();
  const out: MetadataRoute.Sitemap = [url('/', undefined, 1), url('/games', undefined, 0.8), url('/requests', undefined, 0.4)];
  // empty game pages are noindex, so only games with a published guide or collectibles go in
  const withGuides = new Set((guides || []).map((g) => g.game_id as string));
  for (const g of games || []) {
    if (!withGuides.has(g.id) && !withEntries.has(g.id)) continue;
    out.push(url(`/games/${g.id}`, undefined, 0.8));
    if (withEntries.has(g.id)) out.push(url(`/games/${g.id}/compendium`, undefined, 0.6), url(`/games/${g.id}/checklist`, undefined, 0.6));
    if (withMap.has(g.id)) out.push(url(`/games/${g.id}/map`, undefined, 0.6));
    if (withTrophies.has(g.id)) out.push(url(`/games/${g.id}/trophies`, undefined, 0.7));
  }
  for (const g of guides || []) {
    out.push(url(guidePath(g), g.updated_at, 0.9));
    for (const m of missions(g.body)) out.push(url(`${guidePath(g)}/m/${m.slug}`, g.updated_at, 0.7));
    const a = (g.author as unknown as { username: string } | null)?.username;
    if (a) authors.add(a);
  }
  for (const e of entries || []) out.push(url(`/games/${e.game_id}/compendium/${e.key}`, e.created_at, 0.6));
  for (const a of authors) out.push(url(`/u/${encodeURIComponent(a)}`, undefined, 0.4));
  // Next writes <loc> as given, so the "&" between query parts must be escaped for XML
  for (const l of lists) out.push(url(l.replace(/&/g, '&amp;'), undefined, 0.5));
  return out.slice(0, 50000);
}
