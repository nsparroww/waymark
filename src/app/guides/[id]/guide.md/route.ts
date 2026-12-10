import { anonDb, SITE } from '@/lib/site';
import { guideMarkdown } from '@/lib/plaintext';
import { loadCompendium } from '@/lib/compendium';
import { guideIdFrom } from '@/lib/guide-url';

export const revalidate = 3600;

// /guides/<id>/guide.md: the published guide as plain Markdown, for AI crawlers and answer engines
export async function GET(_req: Request, ctx: RouteContext<'/guides/[id]/guide.md'>) {
  const db = anonDb();
  const id = await guideIdFrom(db, (await ctx.params).id);
  if (!id) return new Response('Not found', { status: 404 });
  const { data: g } = await db
    .from('guides')
    .select('id,title,type,summary,body,updated_at,game:games(id,name),author:profiles(username)')
    .eq('id', id)
    .eq('status', 'published')
    .maybeSingle();
  if (!g) return new Response('Not found', { status: 404 });
  const game = g.game as unknown as { id: string; name: string } | null;
  const comp = game ? await loadCompendium(db, game.id) : null;
  const text = guideMarkdown(
    {
      ...g,
      game,
      author: (g.author as unknown as { username: string } | null)?.username || null,
    },
    SITE,
    comp?.entries,
  );
  return new Response(text, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      // the interactive page is the one to show in search results
      Link: `<${SITE}/guides/${id}>; rel="canonical"`,
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
    },
  });
}
