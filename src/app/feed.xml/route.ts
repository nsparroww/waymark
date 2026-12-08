import { siteFeed } from '@/lib/feed';

// RSS feed of new guides and authors' "what's new" notes (for feed readers and Discord bots)
export async function GET() {
  return siteFeed();
}
