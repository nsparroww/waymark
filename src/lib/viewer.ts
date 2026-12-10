import 'server-only';
import { revalidatePath } from 'next/cache';
import { currentUser, supabaseServer } from '@/lib/supabase/server';
import { anonDb } from '@/lib/site';

/**
 * Who a page is rendered for. Public pages are built twice: per request for signed-in readers
 * (their progress, drafts, votes) and once per few minutes for everyone else, served from the
 * cache (src/app/cached, chosen in src/proxy.ts). The cached build reads no cookies and no query.
 */
export type Viewer = {
  cached: boolean;
  /** the database client and signed-in user (null when cached) */
  who: () => ReturnType<typeof currentUser>;
  /** a database client for metadata */
  db: () => Promise<Awaited<ReturnType<typeof supabaseServer>>>;
};

export const live: Viewer = { cached: false, who: currentUser, db: supabaseServer };

export const cached: Viewer = {
  cached: true,
  who: async () => ({ sb: anonDb() as unknown as Awaited<ReturnType<typeof supabaseServer>>, user: null, profile: null }),
  db: async () => anonDb() as unknown as Awaited<ReturnType<typeof supabaseServer>>,
};

/** The query string, or none for the cached build (reading it would make the page per-request). */
export async function query(v: Viewer, sp: Promise<Record<string, string | string[] | undefined>>): Promise<Record<string, string | string[] | undefined>> {
  return v.cached ? {} : await sp;
}


/** After a guide changes: rebuild its cached copy (and its game's, and the home page) on the next visit. */
export function refreshCached(guideId: string, gameId?: string | null) {
  revalidatePath(`/cached/guides/${guideId}`);
  revalidatePath('/guides/[id]/m/[slug]', 'page');
  if (gameId) revalidatePath(`/cached/games/${gameId}`);
  revalidatePath('/cached');
}
