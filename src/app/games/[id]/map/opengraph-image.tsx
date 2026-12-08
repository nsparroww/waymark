import { anonDb, card, OG_SIZE, picture, plural } from '@/lib/og';

export const size = OG_SIZE;
export const contentType = 'image/png';
export const alt = 'Interactive map on HundroRun';

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = anonDb();
  const [{ data: g }, { data: m }, pinned, cats] = await Promise.all([
    db.from('games').select('name,cover_url').eq('id', id).maybeSingle(),
    db.from('game_maps').select('src').eq('game_id', id).maybeSingle(),
    db.from('compendium_entries').select('id', { count: 'exact', head: true }).eq('game_id', id).not('map_x', 'is', null),
    db.from('compendium_sections').select('id', { count: 'exact', head: true }).eq('game_id', id),
  ]);
  if (!g) return card({ kicker: 'Map', title: 'Interactive maps written by players' });
  return card({
    kicker: 'Interactive map',
    title: g.name,
    sub: 'Every collectible pinned, with what you have already found',
    image: await picture(m?.src || g.cover_url, 420, 630, m?.src ? 'cover' : 'cover'),
    accent: '#0f8a8a',
    stats: [plural(pinned.count || 0, 'location') + ' pinned', cats.count ? plural(cats.count, 'category', 'categories') : ''].filter(Boolean),
  });
}
