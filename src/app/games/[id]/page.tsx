import { gameMetadata, gamePage } from './view';
import { live } from '@/lib/viewer';

// signed-in readers get this page built for them on every visit; everyone else gets the cached copy in src/app/cached (see src/proxy.ts)
export const generateMetadata = gameMetadata(live);
export default gamePage(live);
