'use client';
// Follow an author: their guide updates show up in your inbox.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabaseBrowser } from '@/lib/supabase/client';

const NEEDS_DB = 'The site database needs its latest update (migration 1000) first.';

export default function FollowButton({ authorId, name, userId, small = true, initialCount }: { authorId: string; name: string; userId?: string; small?: boolean; initialCount?: number }) {
  const [on, setOn] = useState<boolean | null>(null);
  const [count, setCount] = useState<number | null>(initialCount ?? null);
  const [busy, setBusy] = useState(false);
  const mine = userId === authorId;

  useEffect(() => {
    const sb = supabaseBrowser();
    (async () => {
      if (initialCount === undefined) {
        const { data } = await sb.rpc('follower_count', { p_author: authorId });
        if (typeof data === 'number') setCount(data);
      }
      if (userId && !mine) {
        const { data, error } = await sb.from('follows').select('author_id').eq('author_id', authorId).maybeSingle();
        if (!error) setOn(!!data);
      }
    })();
  }, [authorId, userId, mine, initialCount]);

  async function toggle() {
    if (busy || on === null) return;
    setBusy(true);
    const sb = supabaseBrowser();
    const next = !on;
    const { error } = next ? await sb.from('follows').insert({ author_id: authorId }) : await sb.from('follows').delete().eq('author_id', authorId);
    setBusy(false);
    if (error) return alert(/relation|schema cache|does not exist/i.test(error.message) ? NEEDS_DB : error.message);
    setOn(next);
    setCount((c) => (c ?? 0) + (next ? 1 : -1));
  }

  const n = count ? ` · ${count}` : '';
  if (mine) return count ? <span className="mute small">{count} follower{count === 1 ? '' : 's'}</span> : null;
  if (!userId)
    return (
      <Link className={'btn' + (small ? ' sm' : '')} href={`/login?next=/u/${encodeURIComponent(name)}`}>
        + Follow{n}
      </Link>
    );
  return (
    <button type="button" className={'btn' + (small ? ' sm' : '') + (on ? '' : ' pri')} aria-pressed={!!on} disabled={busy || on === null} onClick={toggle} title={on ? `Stop following ${name}` : `Get ${name}'s guide updates in your inbox`}>
      {on ? '✓ Following' : '+ Follow'}
      {n}
    </button>
  );
}
