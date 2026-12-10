import TipSetting from '@/components/TipSetting';
import ProfileSetting from '@/components/ProfileSetting';
import BadgeKit from '@/components/BadgeKit';
import { guidePath } from '@/lib/guide-url';
import { SITE } from '@/lib/site';
import { LinkChips } from '@/components/AuthorLinks';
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
  const { data: p } = await sb.from('profiles').select('id,username').eq('username', name).maybeSingle();
  const { data: about } = p ? await sb.from('profiles').select('bio').eq('id', p.id).maybeSingle() : { data: null };
  const bio = (about?.bio as string | null)?.trim();
  return p
    ? { title: `${p.username}'s guides`, description: (bio ? `${bio} · Walkthroughs by ${p.username} on HundroRun.` : `Walkthroughs and compendium finds by ${p.username} on HundroRun.`).slice(0, 300), alternates: { canonical: `/u/${encodeURIComponent(p.username)}` } }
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
  // bio and links (none before the writer profiles migration)
  const { data: about } = await sb.from('profiles').select('bio,links').eq('id', p.id).maybeSingle();
  const bio = (about?.bio as string | null)?.trim() || null;
  const links = ((about?.links as string[] | null) || []).filter(Boolean);
  // the games this writer covers, most guides first
  const games = new Map<string, { id: string; name: string; n: number }>();
  for (const g of list) if (g.game) games.set(g.game.id, { id: g.game.id, name: g.game.name, n: (games.get(g.game.id)?.n || 0) + 1 });
  const covered = [...games.values()].sort((a, b) => b.n - a.n);
  return (
    <div className="wrap" style={{ paddingBlock: 24 }}>
      <JsonLd
        data={[
          {
            '@type': 'ProfilePage',
            url: abs(`/u/${encodeURIComponent(p.username)}`),
            ...(p.created_at ? { dateCreated: p.created_at } : {}),
            mainEntity: {
              '@type': 'Person',
              name: p.username,
              url: abs(`/u/${encodeURIComponent(p.username)}`),
              ...(bio ? { description: bio } : {}),
              ...(links.length ? { sameAs: links } : {}),
              ...(covered.length ? { knowsAbout: covered.map((g) => g.name) } : {}),
            },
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
          {bio ? <p className="abio">{bio}</p> : null}
          <LinkChips links={links} />
          {covered.length > 1 ? (
            <p className="agames" aria-label="Games covered">
              {covered.map((g) => (
                <Link key={g.id} href={`/games/${g.id}`}>
                  {g.name}
                </Link>
              ))}
            </p>
          ) : null}
        </div>
        <FollowButton authorId={p.id} name={p.username} userId={user?.id} small={false} initialCount={typeof followers === 'number' ? followers : 0} />
      </div>
      <h2 style={{ marginTop: 24 }}>Guides</h2>
      <div className="glist">
        {list.length ? list.map((g) => <GuideRow key={g.id} g={g} />) : <div className="empty">No published guides yet.</div>}
      </div>
      {user?.id === p.id ? (
        <>
          <ProfileSetting userId={p.id} bio={bio} links={links} />
          <BadgeKit origin={SITE} guides={list.map((g) => ({ title: g.title, path: guidePath(g), steps: g.check_count }))} />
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
