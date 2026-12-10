import { homePage } from '@/app/view';
import { cached } from '@/lib/viewer';

// The home page as everyone who isn't signed in sees it, rebuilt every two minutes (see src/proxy.ts).
export const revalidate = 120;
export { homeMetadata as metadata } from '@/app/view';
export default homePage(cached);
