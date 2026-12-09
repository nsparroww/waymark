import TipSetting from '@/components/TipSetting';
import { tipSite } from '@/lib/tips';
import JsonLd from '@/components/JsonLd';
import { abs } from '@/lib/seo';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { currentUser, supabaseServer } from '@/lib/supabase/server';
import { GUIDE_LIST } from '@/lib/queries';
import { GuideRow } from '@/components/bits';
import FollowButton from '@/components/FollowButton';
import { fmtDate } from '@/lib/format';
import type { GuideListItem } from '@/lib/types';

const ok = (n: string) => /^[A-Za-z0-9_]{3,24}$/.test(n);

export async function generateMetadata(props: PageProps<'/u/[name]'>): Promise<Metadata> {
  const { name } = await props.params;
  if (!ok(name)) return { title: 'Not found' };
  const sb = await supabaseServer();
  const { data: p } = await sb.from('profiles').select('username').eq('username', name).maybeSingle();
  return p
    ? { title: `${p.username}'s guides`, description: `Walkthroughs and compendium finds by ${p.username} on HundroRun.`, alternates: { canonical: `/u/${encodeURIComponent(p.username)}` } }
    : { title: 'Not found' };
}

export default async function AuthorPage(props: PageProps<'/u/[name]'>) {
  const { name } = await props.params;
  if (!ok(name)) notFound();
  const { sb, user } = await currentUser();
  const { data: p } = await sb.from('profiles').select('id,username,created_at').eq('username', name).maybeSingle();
  if (!p) notFound();
  const [{ data: guides }, { count: finds }, { data: followers }] = await Promise.all([
    sb.from('guides').select(GUIDE_LIST).eq('status', 'published').eq('author_id', p.id).order('updated_at', { ascending: false }).limit(100),
    sb.from('compendium_entries').select('id', { count: 'exact', head: true }).eq('created_by', p.id),
    sb.rpc('follower_count', { p_author: p.id }),
  ]);
  const list = (guides || []) as unknown as GuideListItem[];
  // tip link (none before migration 1500)
  const { data: tp } = await sb.from('profiles').select('tip_url').eq('id', p.id).maybeSingle();
  const tip = (tp?.tip_url as string | null) || null;
  return (
    <div className="wrap" style={{ paddingBlock: 24 }}>
      <JsonLd
        data={[
          {
            '@type': 'ProfilePage',
            url: abs(`/u/${encodeURIComponent(p.username)}`),
            ...(p.created_at ? { dateCreated: p.created_at } : {}),
            mainEntity: { '@type': 'Person', name: p.username, url: abs(`/u/${encodeURIComponent(p.username)}`) },
          },
        ]}
      />
      <div className="authorh">
        <span className="avatar" aria-hidden="true">
          {p.username.slice(0, 2).toUpperCase()}
        </span>
        <div>
          <h1 style={{ margin: 0 }}>{p.username}</h1>
          {user?.id === p.id ? <p className="youare">You&apos;re signed in as <b>{p.username}</b>. That&apos;s your username.</p> : null}
          <p className="mute" style={{ margin: '2px 0 0' }}>
            {list.length} guide{list.length === 1 ? '' : 's'} · {finds ?? 0} compendium find{finds === 1 ? '' : 's'} · on HundroRun since {fmtDate(p.created_at)}
          </p>
        </div>
        <FollowButton authorId={p.id} name={p.username} userId={user?.id} small={false} initialCount={typeof followers === 'number' ? followers : 0} />
      </div>
      <h2 style={{ marginTop: 24 }}>Guides</h2>
      <div className="glist">
        {list.length ? list.map((g) => <GuideRow key={g.id} g={g} />) : <div className="empty">No published guides yet.</div>}
      </div>
      {user?.id === p.id ? (
        <>
          <TipSetting userId={p.id} initial={tip} />
          <p className="mute small">
            This is your public page. <Link href="/inbox">Inbox</Link>
          </p>
        </>
      ) : tip ? (
        <p>
          <a className="btn" href={tip} target="_blank" rel="noopener noreferrer nofollow">
            ☕ Support {p.username} on {tipSite(tip)}
          </a>
        </p>
      ) : null}
    </div>
  );
}
