'use client';
// Reader feedback UI: the "Is this right?" vote box (unverified steps and compendium entries)
// and the step panel (votes, comments, suggest a correction).
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { addComment, ago, deleteComment, loadComments, setVote, suggest, type Comment, type Tally, type Vote } from '@/lib/feedback';
import { useKeyboard } from '@/lib/useKeyboard';

export function ConfirmBox({
  tally,
  mine,
  onVote,
  signedIn,
  login,
  what = 'this',
}: {
  tally: Tally;
  mine: Vote | 0;
  /** returns an error message, or '' */
  onVote: (v: Vote | 0) => Promise<string>;
  signedIn: boolean;
  login: string;
  what?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const vote = async (v: Vote) => {
    setBusy(true);
    setErr('');
    setErr(await onVote(mine === v ? 0 : v));
    setBusy(false);
  };
  const total = tally.ups + tally.downs;
  return (
    <div className="confbox">
      <div>
        <b>Not confirmed yet.</b>{' '}
        <span className="mute small">
          {total ? `${tally.ups} found ${what}, ${tally.downs} did not.` : `Been there? Tell others if ${what} is right.`}
        </span>
      </div>
      {signedIn ? (
        <div className="confbtns">
          <button type="button" className={'btn sm' + (mine === 1 ? ' on-yes' : '')} aria-pressed={mine === 1} disabled={busy} onClick={() => vote(1)}>
            ✓ It’s there · {tally.ups}
          </button>
          <button type="button" className={'btn sm' + (mine === -1 ? ' on-no' : '')} aria-pressed={mine === -1} disabled={busy} onClick={() => vote(-1)}>
            ✗ Not there · {tally.downs}
          </button>
        </div>
      ) : (
        <Link className="btn sm" href={login}>
          Sign in to confirm
        </Link>
      )}
      {err ? (
        <p className="err danger small" role="alert">
          {err}
        </p>
      ) : null}
    </div>
  );
}

export function StepPanel({
  guideId,
  checkId,
  text,
  unverified,
  userId,
  isAuthor,
  tally,
  mine,
  login,
  onClose,
  onChange,
}: {
  guideId: string;
  checkId: string;
  text: string;
  unverified: boolean;
  userId?: string;
  isAuthor: boolean;
  tally: Tally;
  mine: Vote | 0;
  login: string;
  onClose: () => void;
  /** comment count or vote changed */
  onChange: (p: { comments?: number; tally?: Tally; mine?: Vote | 0 }) => void;
}) {
  useKeyboard();
  const [list, setList] = useState<Comment[] | null>(null);
  const [draft, setDraft] = useState('');
  const [fix, setFix] = useState('');
  const [showFix, setShowFix] = useState(false);
  const [wording, setWording] = useState(text);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sent, setSent] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    loadComments(guideId, checkId).then((c) => live && setList(c));
    return () => {
      live = false;
    };
  }, [guideId, checkId]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [onClose]);

  async function post(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    const r = await addComment(guideId, checkId, draft);
    setBusy(false);
    if (r.error) return setErr(r.error);
    const next = [...(list || []), r.comment!];
    setList(next);
    setDraft('');
    (document.activeElement as HTMLElement | null)?.blur();
    onChange({ comments: next.length });
  }

  async function remove(c: Comment) {
    if (!confirm('Delete this comment?')) return;
    const m = await deleteComment(c.id);
    if (m) return setErr(m);
    const next = (list || []).filter((x) => x.id !== c.id);
    setList(next);
    onChange({ comments: next.length });
  }

  async function sendFix(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    const w = wording.replace(/\s+/g, ' ').trim();
    const m = await suggest(guideId, checkId, text, fix, w && w !== text.trim() ? w : null);
    setBusy(false);
    if (m) return setErr(m);
    setFix('');
    setShowFix(false);
    setSent(true);
    (document.activeElement as HTMLElement | null)?.blur();
  }

  return (
    <div className="edmodal" role="dialog" aria-modal="true" aria-label="Step comments and corrections" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="edbox steppanel" ref={boxRef}>
        <div className="sheet-h">
          <b>This step</b>
          <button type="button" className="x" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <blockquote className="stepq">{text}</blockquote>
        {err ? (
          <p className="err danger" role="alert">
            {err}
          </p>
        ) : null}

        {unverified ? (
          <ConfirmBox
            tally={tally}
            mine={mine}
            signedIn={!!userId}
            login={login}
            onVote={async (v) => {
              const m = await setVote({ guideId, checkId }, v);
              if (!m) {
                const t = { ...tally };
                if (mine === 1) t.ups--;
                if (mine === -1) t.downs--;
                if (v === 1) t.ups++;
                if (v === -1) t.downs++;
                onChange({ tally: t, mine: v });
              }
              return m;
            }}
          />
        ) : null}

        <h3 className="steph">Comments{list?.length ? ` · ${list.length}` : ''}</h3>
        {list === null ? (
          <p className="mute small">Loading…</p>
        ) : list.length ? (
          <ul className="cmts">
            {list.map((c) => (
              <li key={c.id}>
                <div className="cmt-h">
                  <b>{c.username}</b> <span className="mute small">· {ago(c.created_at)}</span>
                  {userId && (c.user_id === userId || isAuthor) ? (
                    <button type="button" className="linkbtn small" onClick={() => remove(c)}>
                      Delete
                    </button>
                  ) : null}
                </div>
                <p>{c.body}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mute small">No comments yet. Share a tip, a faster route or where you got stuck.</p>
        )}
        {userId ? (
          <form className="cmtform" onSubmit={post}>
            <textarea rows={2} value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={1000} placeholder="Add a comment" aria-label="Add a comment" />
            <button type="submit" className="btn pri" disabled={busy || !draft.trim()}>
              Post
            </button>
          </form>
        ) : (
          <Link className="btn" href={login}>
            Sign in to comment
          </Link>
        )}

        {isAuthor ? (
          <p className="mute small stepfix">
            Readers’ corrections for your guides arrive in your <Link href="/inbox">Inbox</Link>.
          </p>
        ) : sent ? (
          <p className="ok small stepfix" role="status">
            Thanks, your correction was sent to the author.
          </p>
        ) : userId ? (
          showFix ? (
            <form className="cmtform stepfix" onSubmit={sendFix}>
              <label className="fixlbl" htmlFor="fixwording">
                How the step should read <span className="mute">(change what’s wrong)</span>
              </label>
              <textarea id="fixwording" rows={2} value={wording} onChange={(e) => setWording(e.target.value)} maxLength={500} autoFocus />
              <label className="fixlbl" htmlFor="fixwhy">
                Why <span className="mute">(optional)</span>
              </label>
              <textarea id="fixwhy" rows={2} value={fix} onChange={(e) => setFix(e.target.value)} maxLength={1000} placeholder="It’s behind the shop, not inside it" />
              <div className="cmtform-b">
                <button type="button" className="btn" onClick={() => setShowFix(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn pri" disabled={busy || (!fix.trim() && wording.replace(/\s+/g, ' ').trim() === text.trim())}>
                  Send to the author
                </button>
              </div>
            </form>
          ) : (
            <button type="button" className="linkbtn stepfix" onClick={() => setShowFix(true)}>
              ✎ Suggest a correction
            </button>
          )
        ) : null}
      </div>
    </div>
  );
}

/** A correction about the guide as a whole (not one step), sent to the author's inbox. */
export function GuideFix({ guideId, userId, login, forkHref, onClose }: { guideId: string; userId?: string; login: string; forkHref: string; onClose: () => void }) {
  useKeyboard();
  const [fix, setFix] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sent, setSent] = useState(false);
  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    const m = await suggest(guideId, null, '', fix);
    setBusy(false);
    if (m) return setErr(m);
    setSent(true);
    (document.activeElement as HTMLElement | null)?.blur();
  }
  return (
    <div className="edmodal" role="dialog" aria-modal="true" aria-label="Suggest a correction" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="edbox steppanel">
        <div className="sheet-h">
          <b>Suggest a correction</b>
          <button type="button" className="x" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        {err ? (
          <p className="err danger" role="alert">
            {err}
          </p>
        ) : null}
        {sent ? (
          <p className="ok" role="status">
            Thanks, your correction was sent to the author.
          </p>
        ) : userId ? (
          <form className="cmtform" onSubmit={send}>
            <p className="mute small">For one step, use the comment button next to it instead. This goes privately to the guide’s author.</p>
            <textarea rows={4} value={fix} onChange={(e) => setFix(e.target.value)} maxLength={1000} placeholder="What is wrong or missing, and what should it say?" aria-label="Suggested correction" />
            <div className="cmtform-b">
              <button type="button" className="btn" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn pri" disabled={busy || !fix.trim()}>
                Send to the author
              </button>
            </div>
          </form>
        ) : (
          <Link className="btn" href={login}>
            Sign in to suggest a correction
          </Link>
        )}
        <p className="mute small">
          Want to take it in another direction? <Link href={forkHref}>Write your own version of this guide</Link>.
        </p>
      </div>
    </div>
  );
}

/** Questions about one part of a guide: readers ask, the writer answers (marked “Writer”). */
export function QuestionsPanel({
  guideId,
  partId,
  partName,
  userId,
  authorId,
  isAuthor,
  login,
  onClose,
  onCount,
}: {
  guideId: string;
  partId: string;
  partName: string;
  userId?: string;
  authorId?: string | null;
  isAuthor: boolean;
  login: string;
  onClose: () => void;
  onCount: (n: number) => void;
}) {
  useKeyboard();
  const [list, setList] = useState<Comment[] | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    let live = true;
    loadComments(guideId, partId).then((c) => live && setList(c));
    return () => {
      live = false;
    };
  }, [guideId, partId]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [onClose]);

  async function post(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    const r = await addComment(guideId, partId, draft);
    setBusy(false);
    if (r.error) return setErr(r.error);
    const next = [...(list || []), r.comment!];
    setList(next);
    setDraft('');
    onCount(next.length);
  }
  async function remove(c: Comment) {
    if (!confirm('Delete this?')) return;
    const m = await deleteComment(c.id);
    if (m) return setErr(m);
    const next = (list || []).filter((x) => x.id !== c.id);
    setList(next);
    onCount(next.length);
  }

  return (
    <div className="edmodal" role="dialog" aria-modal="true" aria-label={`Questions about ${partName}`} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="edbox steppanel">
        <div className="sheet-h">
          <b>Questions about {partName}</b>
          <button type="button" className="x" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        {err ? (
          <p className="err danger" role="alert">
            {err}
          </p>
        ) : null}
        {list === null ? (
          <p className="mute small">Loading…</p>
        ) : list.length ? (
          <ul className="cmts">
            {list.map((c) => (
              <li key={c.id} className={c.user_id === authorId ? 'by-writer' : ''}>
                <div className="cmt-h">
                  <b>{c.username}</b>
                  {c.user_id === authorId ? <span className="writer-b">Writer</span> : null} <span className="mute small">· {ago(c.created_at)}</span>
                  {userId && (c.user_id === userId || isAuthor) ? (
                    <button type="button" className="linkbtn small" onClick={() => remove(c)}>
                      Delete
                    </button>
                  ) : null}
                </div>
                <p>{c.body}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mute small">{isAuthor ? 'No questions about this part yet.' : 'Stuck here, or something not where the guide says? Ask, and the writer and other players can answer.'}</p>
        )}
        {userId ? (
          <form className="cmtform" onSubmit={post}>
            <textarea rows={2} value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={1000} placeholder={isAuthor ? 'Answer as the writer' : 'Ask a question'} aria-label={isAuthor ? 'Answer' : 'Ask a question'} />
            <button type="submit" className="btn pri" disabled={busy || !draft.trim()}>
              {isAuthor ? 'Answer' : 'Ask'}
            </button>
          </form>
        ) : (
          <Link className="btn" href={login}>
            Sign in to ask
          </Link>
        )}
      </div>
    </div>
  );
}
