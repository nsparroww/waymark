import { guideMetadata, guidePage } from './view';
import { live } from '@/lib/viewer';

// signed-in readers get this page built for them on every visit; everyone else gets the cached copy in src/app/cached (see src/proxy.ts)
export const generateMetadata = guideMetadata(live);
export default guidePage(live);
