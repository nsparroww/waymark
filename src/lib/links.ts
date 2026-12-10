// A writer's links (YouTube, Twitch, socials, website): cleaned the same way the database checks them (migration 20261210000100).

export const MAX_LINKS = 6;
export const MAX_BIO = 300;

/** "youtube.com/@name" or a full address → "https://youtube.com/@name", or null when it isn't a plain web address. */
export function cleanLink(raw: string): string | null {
  let s = raw.trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  s = s.replace(/^http:\/\//i, 'https://').replace(/\/+$/, '');
  if (s.length > 200 || /[\s<>"]/.test(s)) return null;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' && /\.[a-z]{2,}$/i.test(u.hostname) ? s : null;
  } catch {
    return null;
  }
}

const SITES: [RegExp, string][] = [
  [/(^|\.)youtube\.com$|(^|\.)youtu\.be$/, 'YouTube'],
  [/(^|\.)twitch\.tv$/, 'Twitch'],
  [/(^|\.)(x|twitter)\.com$/, 'X'],
  [/(^|\.)bsky\.app$/, 'Bluesky'],
  [/(^|\.)tiktok\.com$/, 'TikTok'],
  [/(^|\.)instagram\.com$/, 'Instagram'],
  [/(^|\.)discord\.(gg|com)$/, 'Discord'],
  [/(^|\.)reddit\.com$/, 'Reddit'],
  [/(^|\.)speedrun\.com$/, 'speedrun.com'],
  [/(^|\.)kick\.com$/, 'Kick'],
  [/(^|\.)github\.com$/, 'GitHub'],
  [/(^|\.)steamcommunity\.com$/, 'Steam'],
  [/(^|\.)gamefaqs\.gamespot\.com$/, 'GameFAQs'],
];

/** "YouTube", "Twitch"… or the site's address for anything else. */
export function linkSite(url: string): string {
  let host = '';
  try {
    host = new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return url;
  }
  return SITES.find(([re]) => re.test(host))?.[1] || host;
}
