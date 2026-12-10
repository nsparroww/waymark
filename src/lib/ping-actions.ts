'use server';
import { pingSearch } from './indexnow';
import { anonDb } from './site';
import { guidePath } from './guide-url';
import { refreshCached } from './viewer';

/** After trophies are added: ask search engines to re-read the trophy page. */
export async function trophiesChanged(gameId: string) {
  if (!/^[a-z0-9-]{1,80}$/.test(gameId)) return;
  pingSearch([`/games/${gameId}/trophies`]);
}

/** After an author posts a "what's new" note: the guide page shows it, so ask for a re-read. */
export async function guideNoted(guideId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(guideId)) return;
  refreshCached(guideId);
  const { data: g } = await anonDb().from('guides').select('id,title').eq('id', guideId).maybeSingle();
  pingSearch([guidePath(g || { id: guideId })]);
}
