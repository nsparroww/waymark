// Readable guide addresses: /guides/gta-vi-100-percent-walkthrough-263e7d82 instead of the bare id.
// The words come from the title (they can change; old words still work and redirect), the last
// 8 characters are the start of the guide's id, which is what the guide is found by.
import type { SupabaseClient } from '@supabase/supabase-js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRETTY = /^(?:[a-z0-9-]*-)?([0-9a-f]{8})$/i;

export function guideSlug(title: string): string {
  const s = String(title || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/%/g, ' percent ')
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  // long titles stop at a whole word
  const cut = s.length > 70 ? s.slice(0, 70).replace(/-[^-]*$/, '') : s;
  return cut || 'guide';
}

/** The guide's address segment, e.g. "gta-vi-100-percent-walkthrough-263e7d82". */
export const guideKey = (g: { id: string; title?: string | null }) => (g.title ? `${guideSlug(g.title)}-${g.id.slice(0, 8)}` : g.id);

/** The guide's page, e.g. "/guides/gta-vi-100-percent-walkthrough-263e7d82". */
export const guidePath = (g: { id: string; title?: string | null }) => `/guides/${guideKey(g)}`;

/** A guide's id from an address segment: a full id, or words ending in the first 8 characters of one. */
export async function guideIdFrom(sb: SupabaseClient, param: string): Promise<string | null> {
  const p = decodeURIComponent(param || '');
  if (UUID.test(p)) return p.toLowerCase();
  const m = PRETTY.exec(p);
  if (!m) return null;
  const pre = m[1].toLowerCase();
  // ids starting with these 8 characters (a range, so the id index is used)
  const { data } = await sb.from('guides').select('id').gte('id', `${pre}-0000-0000-0000-000000000000`).lte('id', `${pre}-ffff-ffff-ffff-ffffffffffff`).limit(2);
  return data?.length === 1 ? (data[0].id as string) : null;
}
