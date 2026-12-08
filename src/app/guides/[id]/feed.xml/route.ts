import { guideFeed } from '@/lib/feed';

// RSS feed of one guide's updates
export async function GET(_req: Request, ctx: RouteContext<'/guides/[id]/feed.xml'>) {
  const { id } = await ctx.params;
  return guideFeed(id);
}
