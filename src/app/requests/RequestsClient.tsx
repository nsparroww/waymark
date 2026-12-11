'use client';
import { useState } from 'react';
import Link from 'next/link';
import { supabaseBrowser } from '@/lib/supabase/client';

export type Req = { id: string; name: string; votes: number; mine: boolean; created_at: string; game_id: string | null };

export default function RequestsClient({ initial, signedIn }: { initial: Req[]; signedIn: boolean }) {
  const [list, setList] = useState(initial);
  const [name, setName] = useState('');
  const [msg, setMsg] = useState<{ text: string; href?: string } | null>(null);
  const [busy, setBusy] = useState('');
  const login = '/login?next=/requests';
  const q = name.trim().toLowerCase();
  const match = q.length >= 2 ? list.filter((r) => r.name.toLowerCase().includes(q)).slice(0, 4) : [];

  async function vote(r: Req) {
    if (busy) return;
    setBusy(r.id);
    const sb = supabaseBrowser();
    const { error } = r.mine ? await sb.from('game_request_votes').delete().eq('request_id', r.id) : await sb.from('game_request_votes').insert({ request_id: r.id });
    setBusy('');
    if (error) return setMsg({ text: error.message });
    setList((l) => l.map((x) => (x.id === r.id ? { ...x, mine: !x.mine, votes: x.votes + (x.mine ? -1 : 1) } : x)).sort((a, b) => b.votes - a.votes));
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const n = name.trim().replace(/\s+/g, ' ');
    if (n.length < 2 || busy) return;
    const same = list.find((r) => r.name.toLowerCase() === n.toLowerCase());
    if (same) {
      if (!same.mine) await vote(same);
      setName('');
      return setMsg({ text: `“${same.name}” was already on the list${same.mine ? '' : ', so your vote went to it'}.` });
    }
    setBusy('new');
    const sb = supabaseBrowser();
    const { data: game } = await sb.from('games').select('id,name').ilike('name', n).maybeSingle();
    if (game) {
      setBusy('');
      return setMsg({ text: `${game.name} already has a page. To ask for a guide, tap “I want a guide for this” there.`, href: `/games/${game.id}` });
    }
    const { data, error } = await sb.from('game_requests').insert({ name: n.slice(0, 80) }).select('id,name,created_at').single();
    if (error) {
      setBusy('');
      return setMsg({ text: /duplicate|unique/i.test(error.message) ? 'Someone just added it. Reload to vote.' : error.message });
    }
    await sb.from('game_request_votes').insert({ request_id: data.id });
    setBusy('');
    setName('');
    setMsg({ text: `Added “${data.name}” with your vote.` });
    setList((l) => [...l, { id: data.id, name: data.name, created_at: data.created_at, votes: 1, mine: true, game_id: null }].sort((a, b) => b.votes - a.votes));
  }

  return (
    <>
      {signedIn ? (
        <form className="reqadd" onSubmit={add}>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Game name, e.g. Hollow Knight: Silksong" maxLength={80} aria-label="Game name" />
          <button className="btn pri" type="submit" disabled={name.trim().length < 2 || !!busy}>
            Request it
          </button>
        </form>
      ) : (
        <p>
          <Link className="btn pri" href={login}>
            Sign in to vote or request a game
          </Link>
        </p>
      )}
      {match.length && !list.some((r) => r.name.toLowerCase() === q) ? <p className="mute small">Already on the list: {match.map((r) => r.name).join(', ')}. Vote below instead of adding it twice.</p> : null}
      {msg ? (
        <p className="note" role="status">
          {msg.text} {msg.href ? <Link href={msg.href}>Open it</Link> : null}
        </p>
      ) : null}
      {list.length ? (
        <ol className="reqlist">
          {list.map((r, i) => (
            <li key={r.id} className={r.mine ? 'mine' : ''}>
              <span className="req-n">{i + 1}</span>
              <span className="req-name">
                {r.name}
                {r.game_id ? (
                  <Link className="req-live" href={`/games/${r.game_id}`}>
                    Has a page now
                  </Link>
                ) : null}
              </span>
              {signedIn ? (
                <button type="button" className={'btn sm' + (r.mine ? ' pri' : '')} aria-pressed={r.mine} disabled={busy === r.id} onClick={() => vote(r)} title={r.mine ? 'Remove your vote' : 'Vote for it'}>
                  ▲ {r.votes}
                </button>
              ) : (
                <Link className="btn sm" href={login}>
                  ▲ {r.votes}
                </Link>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <div className="empty">No requests yet. Be the first.</div>
      )}
    </>
  );
}
