import { anonDb, card, picture, plural } from '@/lib/og';
import { TYPES } from '@/lib/format';
import type { GuideType } from '@/lib/types';
import { guideIdFrom } from '@/lib/guide-url';

// "Share my progress": the preview picture for /guides/[id]?p=40&t=12 links.
// Only numbers come from the link; everything else is read from the guide.
export async function GET(req: Request, ctx: RouteContext<'/guides/[id]/card'>) {
  const id = await guideIdFrom(anonDb(), (await ctx.params).id);
  const q = new URL(req.url).searchParams;
  const p = Math.min(100, Math.max(0, Math.round(Number(q.get('p')) || 0)));
  const t = Math.min(999, Math.max(0, Math.round(Number(q.get('t')) || 0)));
  const { data: g } = id
    ? await anonDb().from('guides').select('title,type,check_count,status,game:games(name,cover_url)').eq('id', id).maybeSingle()
    : { data: null };
  if (!g || g.status !== 'published') return card({ kicker: 'Guide', title: 'Walkthroughs written by players' });
  const game = g.game as unknown as { name: string; cover_url: string | null } | null;
  const done = Math.round((p / 100) * g.check_count);
  const res = await card({
    kicker: game?.name || 'Guide',
    title: p >= 100 ? `100% done: ${g.title}` : `I’m ${p}% through ${g.title}`,
    accent: TYPES[g.type as GuideType]?.c,
    image: await picture(game?.cover_url, 420, 630),
    progress: p,
    stats: [`${done} of ${plural(g.check_count, 'step')}`, t ? `${plural(t, 'trophy', 'trophies')}` : ''].filter(Boolean),
  });
  res.headers.set('Cache-Control', 'public, max-age=3600, s-maxage=86400');
  return res;
}
