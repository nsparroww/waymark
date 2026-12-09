import { card, OG_SIZE } from '@/lib/og';

// the share picture for the home page and any page without its own
export const size = OG_SIZE;
export const contentType = 'image/png';
export const alt = 'HundroRun: game walkthroughs, maps and 100% guides';

export default async function Image() {
  return card({
    kicker: '100% guides · maps · speedruns',
    title: 'Game walkthroughs written by players',
    sub: '100% routes with maps and checklists, trophy guides and speedrun routes',
    stats: ['Checklists', 'Interactive maps', 'Trophy guides'],
  });
}
