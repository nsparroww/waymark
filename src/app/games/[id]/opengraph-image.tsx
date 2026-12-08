import { anonDb, card, OG_SIZE, picture, plural } from '@/lib/og';

export const size = OG_SIZE;
export const contentType = 'image/png';
export const alt = 'Game guides, map and compendium on HundroRun';

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = anonDb();
  const [{ data: g }, guides, entries, pinned] = await Promise.all([
    db.from('games').select('name,genre,release_year,cover_url').eq('id', id).maybeSingle(),
    db.from('guides').select('id', { count: 'exact', head: true }).eq('game_id', id).eq('status', 'published'),
    db.from('compendium_entries').select('id', { count: 'exact', head: true }).eq('game_id', id),
    db.from('compendium_entries').select('id', { count: 'exact', head: true }).eq('game_id', id).not('map_x', 'is', null),
  ]);
  if (!g) return card({ kicker: 'Game', title: 'Walkthroughs written by players' });
  return card({
    kicker: [g.genre, g.release_year].filter(Boolean).join(' · ') || 'Guides',
    title: g.name,
    sub: 'Walkthroughs, collectibles and an interactive map',
    image: await picture(g.cover_url, 420, 630),
    stats: [plural(guides.count || 0, 'guide'), entries.count ? plural(entries.count, 'collectible') : '', pinned.count ? `${pinned.count} on the map` : ''].filter(Boolean),
  });
}
