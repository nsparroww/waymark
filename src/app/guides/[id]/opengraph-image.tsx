import { anonDb, card, OG_SIZE, picture, plural } from '@/lib/og';
import { partName, partPlural } from '@/lib/setup';
import { TYPES } from '@/lib/format';
import type { GuideType } from '@/lib/types';
import { guideIdFrom } from '@/lib/guide-url';

export const size = OG_SIZE;
export const contentType = 'image/png';
export const alt = 'HundroRun guide';

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const id = await guideIdFrom(anonDb(), (await params).id);
  const { data: g } = id
    ? await anonDb().from('guides').select('*,author:profiles(username),game:games(name,cover_url)').eq('id', id).maybeSingle()
    : { data: null };
  if (!g) return card({ kicker: 'Guide', title: 'Walkthroughs written by players' });
  const game = g.game as unknown as { name: string; cover_url: string | null } | null;
  const author = (g.author as unknown as { username: string } | null)?.username || g.author_name || '';
  const t = TYPES[g.type as GuideType];
  const missables = (String(g.body).match(/^:::\s*warn\b/gim) || []).length;
  const linked = new Set(String(g.body).match(/@entry\([\w-]+\)/g) || []).size;
  return card({
    kicker: `${game?.name || 'Guide'} · ${t?.label || 'Guide'}`,
    title: g.title,
    sub: author ? `by ${author}` : undefined,
    accent: t?.c,
    image: await picture(game?.cover_url, 420, 630),
    stats: [plural(g.check_count, 'step'), g.section_count ? plural(g.section_count, partName(g.setup).toLowerCase(), partPlural(g.setup).toLowerCase()) : '', missables ? plural(missables, 'missable') : '', linked ? plural(linked, 'collectible') : ''].filter(Boolean),
  });
}
