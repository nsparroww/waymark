/** Tip pages an author can link to (same list as the database check in migration 1500). */
export const TIP_HOSTS = ['ko-fi.com', 'paypal.me', 'buymeacoffee.com', 'patreon.com', 'streamlabs.com', 'throne.com'];
const RE = /^https:\/\/(www\.)?(ko-fi\.com|paypal\.me|buymeacoffee\.com|patreon\.com|streamlabs\.com|throne\.com)\/[A-Za-z0-9_./-]{1,80}$/;

/** Turns "ko-fi.com/crownlii" or a full link into the stored form, or null when it is not allowed. */
export function cleanTip(raw: string): string | null {
  let s = raw.trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  s = s.replace(/^http:\/\//i, 'https://').replace(/[?#].*$/, '').replace(/\/+$/, '');
  return RE.test(s) ? s : null;
}

/** "Ko-fi", "PayPal"… for the button. */
export function tipSite(url: string): string {
  const h = url.replace(/^https:\/\/(www\.)?/, '').split('/')[0];
  return { 'ko-fi.com': 'Ko-fi', 'paypal.me': 'PayPal', 'buymeacoffee.com': 'Buy Me a Coffee', 'patreon.com': 'Patreon', 'streamlabs.com': 'Streamlabs', 'throne.com': 'Throne' }[h] || h;
}
