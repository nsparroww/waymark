import type { Metadata } from 'next';
import Link from 'next/link';
import { currentUser } from '@/lib/supabase/server';
import RequestsClient, { type Req } from './RequestsClient';

export const metadata: Metadata = { title: 'Game requests', description: 'Vote for the next game that needs a walkthrough on HundroRun.' };

export default async function RequestsPage() {
  const { sb, user } = await currentUser();
  const [{ data, error }, { data: wanted }] = await Promise.all([sb.rpc('request_list'), sb.rpc('wanted_guides')]);
  // games that have a page, where readers asked for a guide (empty before the guide_wants migration runs)
  const want = ((wanted || []) as { game_id: string; name: string; wants: number; guides: number }[]).filter((w) => w.wants > 0);
  const missing = !!error && /function|schema cache|does not exist/i.test(error.message);
  return (
    <div className="wrap reqs" style={{ paddingBlock: 24 }}>
      <h1 style={{ margin: '0 0 4px' }}>Game requests</h1>
      <p className="mute" style={{ marginTop: 0 }}>
        Which game needs a guide next? Vote for it, or add it. Writers see this list, and you can <Link href="/games">start one yourself</Link>.
      </p>
      {want.length ? (
        <>
          <h2 style={{ margin: '20px 0 4px' }}>Guides readers are waiting for</h2>
          <p className="mute" style={{ marginTop: 0 }}>
            These games have a page, and players tapped “I want a guide for this” on it.
          </p>
          <ul className="wanted">
            {want.map((w) => (
              <li key={w.game_id}>
                <Link className="wn" href={`/games/${w.game_id}`}>
                  {w.name}
                </Link>
                <span className="wc">
                  {w.wants} player{w.wants === 1 ? ' wants' : 's want'} one{w.guides ? ` · ${w.guides} guide${w.guides === 1 ? '' : 's'} now` : ''}
                </span>
                <Link className="btn sm" href={`/write?game=${encodeURIComponent(w.game_id)}`}>
                  Write it
                </Link>
              </li>
            ))}
          </ul>
          <h2 style={{ margin: '20px 0 4px' }}>Games without a page yet</h2>
        </>
      ) : null}
      {missing ? <p className="err danger">The site database needs its latest update (migration 1000) first.</p> : <RequestsClient initial={(data || []) as Req[]} signedIn={!!user} />}
    </div>
  );
}
