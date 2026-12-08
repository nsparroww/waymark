'use client';
// The author's inbox: corrections readers sent (mark done or dismiss), recent comments on their
// guides, and the status of corrections this user sent to others.
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';
import { ago } from '@/lib/feedback';
import { applySuggestion } from './actions';

type Status = 'open' | 'done' | 'dismissed';
export type Suggestion = { id: string; guide_id: string; check_id: string | null; step_text: string; body: string; proposed?: string | null; status: Status; created_at: string; username: string; title: string };
export type RecentComment = { id: string; guide_id: string; check_id: string; body: string; created_at: string; username: string; title: string };
export type Sent = { id: string; guide_id: string; check_id: string | null; step_text: string; body: string; status: Status; created_at: string; title: string };

const stepHref = (gid: string, cid: string | null) => `/guides/${gid}${cid ? '#' + cid : ''}`;
const LABEL: Record<Status, string> = { open: 'Waiting for the author', done: 'Fixed by the author', dismissed: 'Not changed' };

export default function InboxClient({ suggestions, comments, sent, hasGuides }: { suggestions: Suggestion[]; comments: RecentComment[]; sent: Sent[]; hasGuides: boolean }) {
  const router = useRouter();
  const [list, setList] = useState(suggestions);
  const [err, setErr] = useState('');
  const open = list.filter((s) => s.status === 'open');
  const closed = list.filter((s) => s.status !== 'open');

  const [applying, setApplying] = useState('');
  async function apply(s: Suggestion) {
    setErr('');
    setApplying(s.id);
    const r = await applySuggestion(s.id);
    setApplying('');
    if (r.error) return setErr(r.error);
    setList((l) => l.map((x) => (x.id === s.id ? { ...x, status: 'done' } : x)));
    router.refresh();
  }

  async function resolve(s: Suggestion, status: Status) {
    setErr('');
    const { error } = await supabaseBrowser()
      .from('guide_suggestions')
      .update({ status, resolved_at: status === 'open' ? null : new Date().toISOString() })
      .eq('id', s.id);
    if (error) return setErr(error.message);
    setList((l) => l.map((x) => (x.id === s.id ? { ...x, status } : x)));
    router.refresh(); // header count
  }

  const card = (s: Suggestion) => (
    <li key={s.id} className={'inb ' + s.status}>
      <div className="inb-h">
        <Link href={stepHref(s.guide_id, s.check_id)}>{s.title}</Link>
        <span className="mute small">
          {' '}
          · {s.username} · {ago(s.created_at)}
        </span>
      </div>
      {s.step_text ? <blockquote className="stepq">{s.step_text}</blockquote> : null}
      <p className="inb-b">{s.body}</p>
      {s.proposed ? (
        <div className="inb-new">
          <small>Suggested wording</small>
          <span>{s.proposed}</span>
        </div>
      ) : null}
      <div className="inb-a">
        {s.status === 'open' ? (
          <>
            {s.proposed && s.check_id ? (
              <button type="button" className="btn sm pri" disabled={applying === s.id} onClick={() => apply(s)} title="Replace the step with this wording. Readers keep their ticks.">
                {applying === s.id ? 'Applying…' : '✓ Apply to my guide'}
              </button>
            ) : null}
            <Link className={'btn sm' + (s.proposed ? '' : ' pri')} href={`/play/${s.guide_id}`}>
              Fix in Play mode
            </Link>
            <button type="button" className="btn sm" onClick={() => resolve(s, 'done')}>
              ✓ Done
            </button>
            <button type="button" className="btn sm" onClick={() => resolve(s, 'dismissed')}>
              Dismiss
            </button>
          </>
        ) : (
          <>
            <span className="mute small">{s.status === 'done' ? '✓ Fixed' : 'Dismissed'}</span>
            <button type="button" className="linkbtn small" onClick={() => resolve(s, 'open')}>
              Reopen
            </button>
          </>
        )}
      </div>
    </li>
  );

  return (
    <>
      {err ? (
        <p className="err danger" role="alert">
          {err}
        </p>
      ) : null}
      {hasGuides ? (
        <>
          <h2 className="inbox-s">Corrections from readers{open.length ? ` · ${open.length}` : ''}</h2>
          {open.length ? <ul className="inbl">{open.map(card)}</ul> : <p className="mute">Nothing to fix. Corrections readers send about your guides show up here.</p>}
          {closed.length ? (
            <details className="inbox-done">
              <summary>Handled ({closed.length})</summary>
              <ul className="inbl">{closed.map(card)}</ul>
            </details>
          ) : null}

          <h2 className="inbox-s">Recent comments on your guides</h2>
          {comments.length ? (
            <ul className="inbl">
              {comments.map((c) => (
                <li key={c.id} className="inb">
                  <div className="inb-h">
                    <Link href={stepHref(c.guide_id, c.check_id)}>{c.title}</Link>
                    <span className="mute small">
                      {' '}
                      · {c.username} · {ago(c.created_at)}
                    </span>
                  </div>
                  <p className="inb-b">{c.body}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mute">No comments yet.</p>
          )}
        </>
      ) : (
        <p className="mute">Once you publish a guide, corrections and comments from readers show up here.</p>
      )}

      {sent.length ? (
        <>
          <h2 className="inbox-s">Corrections you sent</h2>
          <ul className="inbl">
            {sent.map((s) => (
              <li key={s.id} className={'inb ' + s.status}>
                <div className="inb-h">
                  <Link href={stepHref(s.guide_id, s.check_id)}>{s.title}</Link>
                  <span className="mute small"> · {ago(s.created_at)}</span>
                </div>
                <p className="inb-b">{s.body}</p>
                <span className={'inb-st ' + s.status}>{LABEL[s.status]}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </>
  );
}
