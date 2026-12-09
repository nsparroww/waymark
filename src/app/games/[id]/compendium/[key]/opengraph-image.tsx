import { anonDb, card, OG_SIZE, picture } from '@/lib/og';
import { COMP_COLORS } from '@/lib/format';
import { cleanWhere } from '@/lib/entries';

export const size = OG_SIZE;
export const contentType = 'image/png';
export const alt = 'Compendium entry on HundroRun';

export default async function Image({ params }: { params: Promise<{ id: string; key: string }> }) {
  const { id, key } = await params;
  const db = anonDb();
  const [{ data: g }, { data: e }, { data: secs }] = await Promise.all([
    db.from('games').select('name,cover_url').eq('id', id).maybeSingle(),
    db.from('compendium_entries').select('name,category,location,note,image,map_x,unverified,section_id').eq('game_id', id).eq('key', key).maybeSingle(),
    db.from('compendium_sections').select('id,name').eq('game_id', id).order('position').order('created_at'),
  ]);
  if (!g || !e) return card({ kicker: 'Compendium', title: 'Walkthroughs written by players' });
  const i = (secs || []).findIndex((s) => s.id === e.section_id);
  const sec = i < 0 ? null : { name: secs![i].name, color: COMP_COLORS[i % COMP_COLORS.length] };
  return card({
    kicker: `${g.name} · ${[sec?.name, e.category].filter(Boolean).join(' · ')}`,
    title: e.name,
    sub: cleanWhere(e.location) ? `Where: ${cleanWhere(e.location)}` : e.note || undefined,
    accent: sec?.color || '#2f855a',
    image: await picture(e.image || g.cover_url, 420, 630),
    stats: [e.map_x != null ? 'On the map' : '', e.unverified ? 'Not confirmed yet' : ''].filter(Boolean),
  });
}
