import { gameMetadata, gamePage } from '@/app/games/[id]/view';
import { cached } from '@/lib/viewer';

// A game page as everyone who isn't signed in sees it, rebuilt every two minutes (see src/proxy.ts).
export const revalidate = 120;
export function generateStaticParams() {
  return [];
}
export const generateMetadata = gameMetadata(cached);
export default gamePage(cached);
