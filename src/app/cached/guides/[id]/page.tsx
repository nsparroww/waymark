import { guideMetadata, guidePage } from '@/app/guides/[id]/view';
import { cached } from '@/lib/viewer';

// A guide as everyone who isn't signed in sees it, rebuilt every two minutes and right after the author saves (see src/proxy.ts).
export const revalidate = 120;
export function generateStaticParams() {
  return [];
}
export const generateMetadata = guideMetadata(cached);
export default guidePage(cached);
