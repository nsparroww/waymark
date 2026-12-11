'use client';
// "I want a guide for this": on a game page with no guides. The page is cached for signed-out
// readers, so the count and the reader's own vote are loaded here, in the browser.
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';

export default function GuideWant({ gameId, gameName }: { gameId: string; gameName: string }) {
  const [st, setSt] = useState<{ wants: number; mine: boolean; signedIn: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    let on = true;
    const sb = supabaseBrowser();
    Promise.all([sb.auth.getSession(), sb.rpc('guide_want_count', { p_game: gameId })]).then(([{ data: s }, { data, error }]) => {
      if (!on || error) return; // before the migration runs, show nothing
      const row = (Array.isArray(data) ? data[0] : data) as { wants: number; mine: boolean } | undefined;
      setSt({ wants: row?.wants || 0, mine: !!row?.mine, signedIn: !!s.session });
    });
    return () => {
      on = false;
    };
  }, [gameId]);
  if (!st) return null;

  async function toggle() {
    if (!st || busy) return;
    setBusy(true);
    setErr('');
    const sb = supabaseBrowser();
    const { error } = st.mine ? await sb.from('guide_wants').delete().eq('game_id', gameId) : await sb.from('guide_wants').insert({ game_id: gameId });
    setBusy(false);
    if (error) return setErr('That did not save. Try again in a moment.');
    setSt({ ...st, mine: !st.mine, wants: st.wants + (st.mine ? -1 : 1) });
  }

  const others = st.wants - (st.mine ? 1 : 0);
  return (
    <div className="gwant">
      <p>
        {st.mine
          ? `You asked for a guide for ${gameName}${others ? `, with ${others} other player${others === 1 ? '' : 's'}` : ''}. Writers see it on the requests page, and you will find it here when one is published.`
          : st.wants
            ? `${st.wants} player${st.wants === 1 ? ' wants' : 's want'} a guide for ${gameName}.`
            : `Want a guide for ${gameName}? Ask for one: writers see which games readers are waiting for.`}
      </p>
      {st.signedIn ? (
        <button type="button" className={`btn sm${st.mine ? '' : ' pri'}`} aria-pressed={st.mine} disabled={busy} onClick={toggle}>
          {st.mine ? '✓ You asked for one' : '🙋 I want a guide for this'}
        </button>
      ) : (
        <Link className="btn sm pri" href={`/login?next=${encodeURIComponent('/games/' + gameId)}`}>
          🙋 Sign in to ask for a guide
        </Link>
      )}
      {err ? <p className="err">{err}</p> : null}
    </div>
  );
}
