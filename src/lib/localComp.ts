// Compendium ticks for readers who are not signed in, kept in this browser like guide ticks.
// An item is collected if it was ticked by hand here or a guide step that logs it was ticked here
// (guide ticks live under "wm:p:" + guide id). After sign-in the hand ticks move into the account.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { CompData } from './compendium';

export const localCompKey = (gameId: string) => 'hr:comp:' + gameId;

function read<T>(k: string, d: T): T {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : d;
  } catch {
    return d;
  }
}
function write(k: string, v: unknown) {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {}
}

/** Keys collected in this browser: by hand, or by a ticked guide step. */
export function localCollected(gameId: string, data: Pick<CompData, 'entries' | 'linked'>): Set<string> {
  const out = new Set(read<string[]>(localCompKey(gameId), []).filter((k) => data.entries[k]));
  const steps = new Map<string, Set<string>>();
  const ticked = (gid: string) => {
    if (!steps.has(gid)) steps.set(gid, new Set(read<string[]>('wm:p:' + gid, [])));
    return steps.get(gid)!;
  };
  for (const [key, links] of Object.entries(data.linked)) if (data.entries[key] && links.some((l) => ticked(l.gid).has(l.cid))) out.add(key);
  return out;
}

/** Collect or un-collect in this browser; the guide steps that log the item tick (or untick) too. */
export function toggleLocal(gameId: string, data: Pick<CompData, 'linked'>, key: string, on: boolean) {
  const links = data.linked[key] || [];
  const mine = new Set(read<string[]>(localCompKey(gameId), []));
  if (on && !links.length) mine.add(key);
  if (!on) mine.delete(key);
  write(localCompKey(gameId), [...mine]);
  const byGuide = new Map<string, string[]>();
  for (const l of links) byGuide.set(l.gid, [...(byGuide.get(l.gid) || []), l.cid]);
  for (const [gid, cids] of byGuide) {
    const p = new Set(read<string[]>('wm:p:' + gid, []));
    for (const c of cids) {
      if (on) p.add(c);
      else p.delete(c);
    }
    write('wm:p:' + gid, [...p]);
  }
}

/** After sign-in: hand ticks from this browser go into the account. Returns how many moved. */
export async function moveLocalToAccount(sb: SupabaseClient, gameId: string, data: Pick<CompData, 'entries'>): Promise<string[]> {
  const keys = read<string[]>(localCompKey(gameId), []).filter((k) => data.entries[k]);
  if (!keys.length) return [];
  const { error } = await sb.from('compendium_progress').upsert(
    keys.map((k) => ({ entry_id: data.entries[k].id })),
    { onConflict: 'user_id,entry_id', ignoreDuplicates: true },
  );
  if (error) return [];
  try {
    localStorage.removeItem(localCompKey(gameId));
  } catch {}
  return keys;
}
