const BASE = process.env.NEXT_PUBLIC_SUPABASE_URL || '';

/** Turns a stored image reference into a safe URL: a public storage path, a site path, or https. */
export function mediaUrl(ref: string): string {
  const r = String(ref || '');
  if (/^https?:\/\//i.test(r) || (r.startsWith('/') && !r.startsWith('//')) || /^data:image\/(png|jpeg|webp|gif);/i.test(r)) return r;
  if (!/^[\w./-]+$/.test(r) || r.includes('..')) return '';
  return `${BASE}/storage/v1/object/public/guide-media/${r}`;
}
