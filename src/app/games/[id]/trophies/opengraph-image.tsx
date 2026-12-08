import { anonDb, card, OG_SIZE, picture, plural } from '@/lib/og';

export const size = OG_SIZE;
export const contentType = 'image/png';
export const alt = 'Trophy guide on HundroRun';

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = anonDb();
  const [{ data: game }, { data: sec }] = await Promise.all([
    db.from('games').select('name,cover_url').eq('id', id).maybeSingle(),
    db.from('compendium_sections').select('id,totals').eq('game_id', id).eq('kind', 'trophies').maybeSingle(),
  ]);
  const { data: rows } = sec ? await db.from('compendium_entries').select('grade,missable').eq('section_id', sec.id) : { data: [] as { grade: string | null; missable: boolean }[] };
  const list = rows || [];
  const n = (g: string) => list.filter((r) => (r.grade || 'bronze') === g).length;
  const total = Number((sec?.totals as Record<string, number> | null)?.['']) || list.length;
  const missable = list.filter((r) => r.missable).length;
  return card({
    kicker: 'Trophy guide',
    title: `${game?.name || 'Game'} trophies`,
    sub: total ? `All ${total} trophies, how to get each one, and where they unlock in the walkthrough` : 'Every trophy and how to get it',
    image: await picture(game?.cover_url, 420, 630),
    stats: [n('platinum') ? 'Platinum' : '', n('gold') ? `${n('gold')} gold` : '', n('silver') ? `${n('silver')} silver` : '', n('bronze') ? `${n('bronze')} bronze` : '', missable ? plural(missable, 'missable') : ''].filter(Boolean),
  });
}
