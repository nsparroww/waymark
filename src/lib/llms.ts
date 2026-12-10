import 'server-only';
// llms.txt (https://llmstxt.org): a plain-text map of the site for AI crawlers and answer engines.
import { anonDb, SITE } from './site';
import { TYPES } from './format';
import { bothNames } from './seo';
import { guideMarkdown } from './plaintext';
import { loadCompendium } from './compendium';
import type { GuideType } from './types';
import { guidePath } from '@/lib/guide-url';

const INTRO = `# HundroRun

> Game walkthroughs written by players: 100% routes with step-by-step checklists and interactive maps, collectible compendiums, trophy guides, lore guides and speedrun routes.

Every guide page on ${SITE.replace(/^https?:\/\//, '')} is server-rendered HTML. Each published guide also has a plain Markdown copy (the "plain text" links below), and ${SITE}/llms-full.txt holds all of them in one file. Guides are written and kept up to date by their authors; please credit the author and link the guide page when you quote one.`;

type Row = { id: string; title: string; type: string; summary: string | null; body: string; updated_at: string | null; check_count: number | null; section_count: number | null; game: { id: string; name: string } | null; author: { username: string } | null };

async function published(withBody: boolean) {
  const { data } = await anonDb()
    .from('guides')
    .select(`id,title,type,summary,updated_at,check_count,section_count${withBody ? ',body' : ''},game:games(id,name),author:profiles(username)`)
    .eq('status', 'published')
    .order('updated_at', { ascending: false })
    .limit(withBody ? 50 : 500);
  return (data || []) as unknown as Row[];
}

export async function llmsIndex(): Promise<string> {
  // a build without database settings (or a database hiccup) still serves the intro
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return `${INTRO}\n`;
  const db = anonDb();
  const [guides, { data: games }, { data: entries }, { data: maps }, { data: tsecs }] = await Promise.all([
    published(false),
    db.from('games').select('id,name').order('name').limit(2000),
    db.from('compendium_entries').select('game_id').limit(20000),
    db.from('game_maps').select('game_id').limit(5000),
    db.from('compendium_sections').select('game_id').eq('kind', 'trophies').limit(5000),
  ]);
  const count = new Map<string, number>();
  for (const e of entries || []) count.set(e.game_id, (count.get(e.game_id) || 0) + 1);
  const withMap = new Set((maps || []).map((m) => m.game_id as string));
  const withTrophies = new Set((tsecs || []).map((t) => t.game_id as string));
  const guidesPer = new Map<string, number>();
  for (const g of guides) if (g.game) guidesPer.set(g.game.id, (guidesPer.get(g.game.id) || 0) + 1);

  const lines = [INTRO, '', '## Guides', ''];
  if (!guides.length) lines.push('No published guides yet.');
  for (const g of guides) {
    const facts = [g.check_count ? `${g.check_count} steps` : '', g.section_count && g.section_count > 1 ? `${g.section_count} parts` : '', g.author ? `by ${g.author.username}` : '', g.updated_at ? `updated ${g.updated_at.slice(0, 10)}` : ''].filter(Boolean).join(', ');
    const what = `${TYPES[g.type as GuideType]?.label || 'Full'} guide${g.game ? ` for ${bothNames(g.game.name)}` : ''}`;
    lines.push(`- [${g.title}](${SITE}${guidePath(g)}): ${g.summary?.trim() || what}${facts ? ` (${facts})` : ''}. Plain text: ${SITE}/guides/${g.id}/guide.md`);
  }

  const hubs = (games || []).filter((g) => guidesPer.has(g.id) || count.has(g.id));
  lines.push('', '## Games with guides or collectible lists', '');
  for (const g of hubs) {
    const parts = [guidesPer.get(g.id) ? `${guidesPer.get(g.id)} guide${guidesPer.get(g.id) === 1 ? '' : 's'}` : ''];
    if (count.has(g.id)) parts.push(`collectibles (${count.get(g.id)}): ${SITE}/games/${g.id}/compendium`, `checklists: ${SITE}/games/${g.id}/checklist`);
    if (withMap.has(g.id)) parts.push(`interactive map: ${SITE}/games/${g.id}/map`);
    if (withTrophies.has(g.id)) parts.push(`trophy guide: ${SITE}/games/${g.id}/trophies`);
    lines.push(`- [${bothNames(g.name)}](${SITE}/games/${g.id}): ${parts.filter(Boolean).join('; ')}`);
  }

  lines.push(
    '',
    '## Optional',
    '',
    `- [All games](${SITE}/games): every game on the site, grouped by series`,
    `- [Game requests](${SITE}/requests): games players want guides for`,
    `- [Updates feed (RSS)](${SITE}/feed.xml): new guides and guide updates`,
    `- [Sitemap](${SITE}/sitemap.xml)`,
  );
  return lines.join('\n') + '\n';
}

export async function llmsFull(): Promise<string> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return `${INTRO}\n`;
  const guides = await published(true);
  const db = anonDb();
  const comps = new Map<string, Awaited<ReturnType<typeof loadCompendium>>>();
  for (const id of new Set(guides.map((g) => g.game?.id).filter((x): x is string => !!x))) comps.set(id, await loadCompendium(db, id));
  const parts = guides.map((g) => guideMarkdown({ ...g, author: g.author?.username || null }, SITE, (g.game && comps.get(g.game.id)?.entries) || {}));
  return `${INTRO}\n\nBelow: every published guide in full, newest first.\n\n${parts.map((p) => `\n${p}`).join('\n\n')}`;
}

export const textResponse = (body: string) =>
  new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400' } });
