import Link from 'next/link';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/supabase/server';
import { followUpdates } from '@/lib/follows';
import { fmtDate } from '@/lib/format';
import FollowSeen from './FollowSeen';
import DigestToggle from './DigestToggle';
import InboxClient, { type Suggestion, type RecentComment, type Sent } from './InboxClient';
import { guidePath } from '@/lib/guide-url';

// with the suggested wording (migration 1500), or without it on an older database
async function authorSuggestions(sb: Awaited<ReturnType<typeof currentUser>>['sb'], ids: string[]) {
  const q = (cols: string) => sb.from('guide_suggestions').select(cols + ',author:profiles(username)').in('guide_id', ids).order('created_at', { ascending: false }).limit(200);
  const r = await q('id,guide_id,check_id,step_text,body,proposed,status,created_at');
  return r.error && /proposed/.test(r.error.message) ? q('id,guide_id,check_id,step_text,body,status,created_at') : r;
}

export const metadata: Metadata = { title: 'Inbox' };

export default async function InboxPage() {
  const { sb, user } = await currentUser();
  if (!user) redirect('/login?next=/inbox');
  const { data: mine } = await sb.from('guides').select('id,title').eq('author_id', user.id).limit(500);
  const ids = (mine || []).map((g) => g.id);
  const titles = Object.fromEntries((mine || []).map((g) => [g.id, g.title as string]));
  const none = { data: [], error: null };
  const [sug, cmt, sent, fol] = await Promise.all([
    ids.length
      ? authorSuggestions(sb, ids)
      : Promise.resolve(none),
    ids.length
      ? sb.from('step_comments').select('id,guide_id,check_id,body,created_at,author:profiles(username)').in('guide_id', ids).neq('user_id', user.id).order('created_at', { ascending: false }).limit(30)
      : Promise.resolve(none),
    sb.from('guide_suggestions').select('id,guide_id,check_id,step_text,body,status,created_at,guide:guides(title)').eq('user_id', user.id).order('created_at', { ascending: false }).limit(50),
    followUpdates(sb, user.id),
  ]);
  const missing = [sug, cmt, sent].some((r) => r.error && /relation|schema cache|does not exist/i.test(r.error.message));
  // weekly email setting (false before the weekly email migration)
  const { data: dg } = await sb.from('profiles').select('digest_email').eq('id', user.id).maybeSingle();
  const name = (a: unknown) => (a as { username: string } | null)?.username || 'deleted user';

  return (
    <div className="wrap inbox">
      <h1>Inbox</h1>
      {fol.following ? <DigestToggle userId={user.id} initial={!!dg?.digest_email} following={fol.following} /> : null}
      {fol.updates.length ? (
        <section className="inbox-sec">
          <div className="sechead">
            <h2>New from authors you follow · {fol.updates.length}</h2>
            <FollowSeen />
          </div>
          <ul className="inbox-list">
            {fol.updates.map((u) => (
              <li key={u.id} className="inbox-i">
                <Link href={guidePath(u)}>
                  <b>{u.title}</b>
                </Link>
                {u.notes.map((n) => (
                  <span key={n.at} className="inote">
                    📣 {n.note}
                    {n.added ? <em> · +{n.added} steps</em> : null} <span className="mute small">{fmtDate(n.at)}</span>
                  </span>
                ))}
                <span className="mute small">
                  {u.game} · by <Link href={`/u/${encodeURIComponent(u.author)}`}>{u.author}</Link> · updated {fmtDate(u.updated_at)} · {u.checks} steps
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : fol.following ? (
        <p className="mute small">No new updates from the {fol.following} author{fol.following === 1 ? '' : 's'} you follow.</p>
      ) : null}
      {missing ? (
        <p className="err danger">The site database needs its latest update (migration 0700) before the inbox works.</p>
      ) : (
        <InboxClient
          suggestions={((sug.data || []) as unknown as Record<string, unknown>[]).map((s) => ({ ...(s as unknown as Suggestion), username: name(s.author), title: titles[s.guide_id as string] || 'Guide' }))}
          comments={((cmt.data || []) as Record<string, unknown>[]).map((c) => ({ ...(c as unknown as RecentComment), username: name(c.author), title: titles[c.guide_id as string] || 'Guide' }))}
          sent={((sent.data || []) as Record<string, unknown>[]).map((s) => ({ ...(s as unknown as Sent), title: (s.guide as { title: string } | null)?.title || 'Guide' }))}
          hasGuides={ids.length > 0}
        />
      )}
      <p className="mute small">
        Readers can comment on any step, and send you a correction from the comment button next to it. <Link href="/write">Write a guide</Link>
      </p>
    </div>
  );
}
