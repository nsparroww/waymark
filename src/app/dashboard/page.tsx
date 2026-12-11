/* eslint-disable @next/next/no-img-element -- small cover thumbnails */
// The writer's dashboard: how readers use each guide, and the questions waiting for an answer.
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/supabase/server';
import { fmtDate, TYPES } from '@/lib/format';
import { guidePath } from '@/lib/guide-url';
import { mediaUrl } from '@/lib/media';
import type { GuideType } from '@/lib/types';

export const metadata: Metadata = { title: 'Your guides' };

type Stat = { guide_id: string; readers: number; finished: number; avg_pct: number; active_week: number; ticks_week: number };
type Q = { id: string; guide_id: string; check_id: string; body: string; created_at: string; user_id: string; author: { username: string } | null };

export default async function Dashboard() {
  const { sb, user } = await currentUser();
  if (!user) redirect('/login?next=/dashboard');
  const [{ data: me }, { data: rows }, stats, fol] = await Promise.all([
    sb.from('profiles').select('username').eq('id', user.id).maybeSingle(),
    sb.from('guides').select('id,title,type,status,version,updated_at,like_count,check_count,section_count,game:games(name,cover_url)').eq('author_id', user.id).order('updated_at', { ascending: false }).limit(200),
    sb.rpc('writer_stats'),
    sb.rpc('follower_count', { p_author: user.id }),
  ]);
  const guides = (rows || []) as unknown as { id: string; title: string; type: GuideType; status: string; version: number; updated_at: string; like_count: number; check_count: number; section_count: number; game: { name: string; cover_url: string | null } | null }[];
  const ids = guides.map((g) => g.id);
  const pl = (n: number, one: string, many: string) => (n === 1 ? one : many);
  const per = new Map<string, Stat>(((stats.data || []) as Stat[]).map((s) => [s.guide_id, s]));
  const noStats = !!stats.error;

  // questions and comments: a thread is waiting when its latest message isn't the writer's
  const { data: cm } = ids.length
    ? await sb.from('step_comments').select('id,guide_id,check_id,body,created_at,user_id,author:profiles(username)').in('guide_id', ids).order('created_at', { ascending: false }).limit(500)
    : { data: [] };
  const latest = new Map<string, Q>();
  const perGuide = new Map<string, number>();
  for (const c of (cm || []) as unknown as Q[]) {
    const k = c.guide_id + '|' + c.check_id;
    if (!latest.has(k)) latest.set(k, c);
    if (c.user_id !== user.id) perGuide.set(c.guide_id, (perGuide.get(c.guide_id) || 0) + 1);
  }
  const waiting = [...latest.values()].filter((c) => c.user_id !== user.id).slice(0, 20);
  const title = new Map(guides.map((g) => [g.id, g]));

  const sum = (f: (s: Stat) => number) => [...per.values()].reduce((n, s) => n + f(s), 0);
  const tiles = [
    { n: (fol.data as number) || 0, l: 'followers' },
    { n: sum((s) => s.readers), l: 'readers' },
    { n: sum((s) => s.active_week), l: 'played this week' },
    { n: guides.reduce((n, g) => n + (g.like_count || 0), 0), l: 'found it helpful' },
  ];

  return (
    <div className="wrap dash">
      <div className="dash-h">
        <div>
          <h1>Your guides</h1>
          {me?.username ? (
            <p className="mute" style={{ margin: '4px 0 0' }}>
              <Link href={`/u/${encodeURIComponent(me.username)}`}>Your public page</Link> · <Link href="/inbox">Inbox</Link>
            </p>
          ) : null}
        </div>
        <Link className="btn pri" href="/write">
          Write a new guide
        </Link>
      </div>

      {guides.length ? (
        <>
          <div className="dash-tiles">
            {tiles.map((t) => (
              <div key={t.l} className="dash-tile">
                <b>{noStats && (t.l === 'readers' || t.l === 'played this week') ? '–' : t.n.toLocaleString()}</b>
                <span>{t.l}</span>
              </div>
            ))}
          </div>
          {noStats ? <p className="mute small">Reader numbers appear once the site database has its latest update (writer stats).</p> : null}

          <section className="dash-sec">
            <h2>Waiting for your answer{waiting.length ? ` · ${waiting.length}` : ''}</h2>
            {waiting.length ? (
              <ul className="dash-qs">
                {waiting.map((c) => {
                  const g = title.get(c.guide_id);
                  return (
                    <li key={c.id}>
                      <Link href={`${g ? guidePath(g) : `/guides/${c.guide_id}`}#${c.check_id}`}>
                        <span className="dash-q">“{c.body.length > 180 ? c.body.slice(0, 180) + '…' : c.body}”</span>
                        <span className="mute small">
                          {c.author?.username || 'a reader'} · {g?.title || 'your guide'} · {fmtDate(c.created_at)}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mute">Nothing waiting. Questions readers ask under your guides show up here.</p>
            )}
          </section>

          <section className="dash-sec">
            <h2>Each guide</h2>
            <div className="dash-list">
              {guides.map((g) => {
                const s = per.get(g.id);
                return (
                  <div key={g.id} className="dash-g">
                    {g.game?.cover_url ? <img src={mediaUrl(g.game.cover_url)} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="dash-noart" />}
                    <div className="dash-gb">
                      <div className="dash-gt">
                        <span className="badge" style={{ ['--c' as string]: TYPES[g.type]?.c }}>
                          {TYPES[g.type]?.label}
                        </span>
                        {g.status !== 'published' ? <span className="badge">Draft</span> : null}
                        <Link href={guidePath(g)}>
                          <b>{g.title}</b>
                        </Link>
                      </div>
                      <span className="mute small">
                        {g.game?.name} · v{g.version} · updated {fmtDate(g.updated_at)} · {g.check_count} steps
                      </span>
                      <div className="dash-nums">
                        <span>
                          <b>{s ? s.readers : '–'}</b> {pl(s?.readers ?? 0, 'reader', 'readers')}
                        </span>
                        <span>
                          <b>{s ? `${s.avg_pct}%` : '–'}</b> average progress
                        </span>
                        <span>
                          <b>{s ? s.finished : '–'}</b> finished
                        </span>
                        <span>
                          <b>{s ? s.active_week : '–'}</b> this week
                        </span>
                        <span>
                          <b>{g.like_count || 0}</b> helpful
                        </span>
                        <span>
                          <b>{perGuide.get(g.id) || 0}</b> {pl(perGuide.get(g.id) || 0, 'comment', 'comments')}
                        </span>
                      </div>
                    </div>
                    <div className="dash-acts">
                      <Link className="btn sm pri" href={`/write?edit=${g.id}`}>
                        Edit
                      </Link>
                      <Link className="btn sm" href={guidePath(g)}>
                        View
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="mute small">Readers are players signed in who ticked at least one step. Players reading without an account aren’t counted.</p>
          </section>
        </>
      ) : (
        <div className="writebox" style={{ marginTop: 20 }}>
          <div>
            <h2>You haven’t written a guide yet</h2>
            <p className="mute">Pick any game, choose what kind of guide it is and start with one step. This page then shows how players use it.</p>
          </div>
          <Link className="btn pri" href="/write">
            Start writing
          </Link>
        </div>
      )}
    </div>
  );
}
