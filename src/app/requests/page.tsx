import type { Metadata } from 'next';
import Link from 'next/link';
import { currentUser } from '@/lib/supabase/server';
import RequestsClient, { type Req } from './RequestsClient';

export const metadata: Metadata = { title: 'Game requests', description: 'Vote for the next game that needs a walkthrough on HundroRun.' };

export default async function RequestsPage() {
  const { sb, user } = await currentUser();
  const { data, error } = await sb.rpc('request_list');
  const missing = !!error && /function|schema cache|does not exist/i.test(error.message);
  return (
    <div className="wrap reqs" style={{ paddingBlock: 24 }}>
      <h1 style={{ margin: '0 0 4px' }}>Game requests</h1>
      <p className="mute" style={{ marginTop: 0 }}>
        Which game needs a guide next? Vote for it, or add it. Writers see this list, and you can <Link href="/games">start one yourself</Link>.
      </p>
      {missing ? <p className="err danger">The site database needs its latest update (migration 1000) first.</p> : <RequestsClient initial={(data || []) as Req[]} signedIn={!!user} />}
    </div>
  );
}
