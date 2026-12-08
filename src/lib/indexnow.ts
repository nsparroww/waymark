import { after } from 'next/server';
import { SITE } from './site';

// IndexNow tells Bing, Yandex, Seznam and Naver (and through Bing: DuckDuckGo, Yahoo, ChatGPT search)
// that a page changed, so it is re-read within minutes instead of days. The key is public by design:
// it only proves the site owns public/<key>.txt.
const KEY = 'b0cd84b48ab8dbf4dd382ebad6774fdd';
const recent = new Map<string, number>();

/** Asks search engines to re-read these pages, after the response is sent. Production only; each page at most every 30 minutes. */
export function pingSearch(paths: string[]) {
  if (process.env.VERCEL_ENV !== 'production') return;
  const now = Date.now();
  const urls = [...new Set(paths)].filter((p) => now - (recent.get(p) || 0) > 30 * 60_000).map((p) => new URL(p, SITE).toString());
  if (!urls.length) return;
  for (const u of urls) recent.set(new URL(u).pathname, now);
  after(async () => {
    try {
      await fetch('https://api.indexnow.org/indexnow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ host: new URL(SITE).host, key: KEY, keyLocation: new URL(`/${KEY}.txt`, SITE).toString(), urlList: urls }),
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      // best effort: the sitemap still covers it
    }
  });
}
