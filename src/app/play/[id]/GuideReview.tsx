'use client';
// "Review my guide": an AI editor reads the whole guide and says where it could improve.
// Only the writer sees it. Notes are suggestions; simple swaps (typos) get a one-tap fix.
import { useEffect, useMemo, useState } from 'react';
import type { Review, ReviewIssue, ReviewKind } from '@/lib/review';

const KIND_LABEL: Record<ReviewKind, string> = { typo: 'Typo', grammar: 'Grammar', clarity: 'Unclear', missing: 'Missing info', structure: 'Structure', accuracy: 'Check this', style: 'Style' };
const SEV_ORDER = { high: 0, medium: 1, low: 2 } as const;
const FILTERS: { id: string; label: string; kinds: ReviewKind[] }[] = [
  { id: 'all', label: 'All', kinds: [] },
  { id: 'words', label: 'Typos & grammar', kinds: ['typo', 'grammar'] },
  { id: 'clear', label: 'Clarity', kinds: ['clarity', 'style'] },
  { id: 'gaps', label: 'Missing & structure', kinds: ['missing', 'structure', 'accuracy'] },
];
type Saved = { at: number; review: Review; done: number[] };
const storeKey = (id?: string) => 'wm:review:' + (id || 'new');

/** body line (0-based) holding the quoted text, or -1 */
function lineOf(body: string, quote: string): number {
  const q = quote.trim();
  if (!q) return -1;
  const ls = body.split('\n');
  const i = ls.findIndex((l) => l.includes(q));
  return i;
}

export default function GuideReview({
  guideId,
  paid,
  draft,
  body,
  onSaveBody,
  onOpenLine,
  onClose,
}: {
  /** a saved guide's id; a new draft is reviewed from `draft` instead */
  guideId?: string;
  /** a paying member; everyone else sees what the review does and that it is for members */
  paid: boolean;
  draft?: { title: string; type: string; gameId: string };
  body: string;
  onSaveBody: (next: string, msg: string) => Promise<boolean>;
  onOpenLine: (line: number) => void;
  onClose: () => void;
}) {
  const [saved, setSaved] = useState<Saved | null>(() => {
    try {
      return JSON.parse(localStorage.getItem(storeKey(guideId)) || 'null');
    } catch {
      return null;
    }
  });
  const [running, setRunning] = useState(false);
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState('all');
  const [busy, setBusy] = useState(-1);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [onClose]);

  function keep(next: Saved | null) {
    setSaved(next);
    try {
      if (next) localStorage.setItem(storeKey(guideId), JSON.stringify(next));
      else localStorage.removeItem(storeKey(guideId));
    } catch {}
  }

  async function run() {
    if (running) return;
    setRunning(true);
    setErr('');
    try {
      const res = await fetch('/api/review', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ guideId, body, ...draft }) });
      const data = (await res.json().catch(() => ({}))) as { review?: Review; error?: string };
      if (!res.ok || !data.review) setErr(data.error || 'The review failed. Try again in a minute.');
      else keep({ at: Date.now(), review: data.review, done: [] });
    } catch {
      setErr('Could not reach the reviewer. Check your connection and try again.');
    } finally {
      setRunning(false);
    }
  }

  const list = useMemo(() => {
    if (!saved) return [];
    const f = FILTERS.find((x) => x.id === filter)!;
    return saved.review.issues
      .map((issue, i) => ({ issue, i }))
      .filter(({ i }) => !saved.done.includes(i))
      .filter(({ issue }) => !f.kinds.length || f.kinds.includes(issue.kind))
      .sort((a, b) => SEV_ORDER[a.issue.severity] - SEV_ORDER[b.issue.severity] || a.i - b.i);
  }, [saved, filter]);
  const left = saved ? saved.review.issues.length - saved.done.length : 0;

  const markDone = (i: number) => saved && keep({ ...saved, done: [...saved.done, i] });

  async function apply(issue: ReviewIssue, i: number) {
    if (!body.includes(issue.quote)) return setErr('That text has changed since the review, so it cannot be fixed automatically.');
    setBusy(i);
    setErr('');
    try {
      if (await onSaveBody(body.replace(issue.quote, issue.replacement), 'Fixed')) markDone(i);
    } finally {
      setBusy(-1);
    }
  }

  return (
    <div className="edmodal" role="dialog" aria-modal="true" aria-labelledby="rv-h" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="edbox gcheck rview">
        <div className="sheet-h">
          <b id="rv-h">Review my guide</b>
          <button type="button" className="x" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        {!paid ? (
          <div className="rv-intro rv-lock">
            <p style={{ margin: 0 }}>
              <b>🔒 AI review is for paying members.</b>
            </p>
            <p style={{ margin: 0 }}>An AI editor reads your whole guide and tells you where it could be better: typos, steps that are hard to follow, missing info and structure. Typos get a one-tap fix.</p>
            <div>
              <a className="btn pri" href="/membership">
                Become a member
              </a>
            </div>
            <p className="mute small" style={{ margin: 0 }}>
              The free “✓ Check my guide” still catches spelling and common slips.
            </p>
          </div>
        ) : null}

        {paid && !saved && !running ? (
          <div className="rv-intro">
            <p style={{ margin: 0 }}>An AI editor reads your whole guide and tells you where it could be better: typos, steps that are hard to follow, missing info and structure.</p>
            <p className="mute small" style={{ margin: 0 }}>
              Only you see the review. Nothing in your guide changes unless you tap a fix. It takes up to a minute.
            </p>
            <div>
              <button type="button" className="btn pri" onClick={run}>
                ✨ Review my guide
              </button>
            </div>
          </div>
        ) : null}

        {running ? (
          <div className="rv-wait" role="status" aria-live="polite">
            <span className="rv-spin" aria-hidden="true" />
            <span>Reading your guide… this can take up to a minute.</span>
          </div>
        ) : null}

        {err ? (
          <p className="err danger" role="alert">
            {err}
          </p>
        ) : null}

        {paid && saved && !running ? (
          <>
            <div className="rv-sum">
              <p style={{ margin: 0 }}>{saved.review.summary}</p>
              {saved.review.strengths.length ? (
                <ul className="rv-good">
                  {saved.review.strengths.map((s, k) => (
                    <li key={k}>{s}</li>
                  ))}
                </ul>
              ) : null}
              <p className="mute small" style={{ margin: 0 }}>
                {left ? `${left} suggestion${left === 1 ? '' : 's'}` : 'All suggestions dealt with. Nice work.'} · reviewed {new Date(saved.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} ·{' '}
                <button type="button" className="linkbtn" onClick={run}>
                  Review again
                </button>
              </p>
            </div>
            {saved.review.issues.length ? (
              <div className="rv-filters" role="group" aria-label="Show">
                {FILTERS.map((f) => (
                  <button key={f.id} type="button" className={'chip' + (filter === f.id ? ' on' : '')} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
                    {f.label}
                  </button>
                ))}
              </div>
            ) : null}
            <div className="gc-list">
              {list.map(({ issue, i }) => {
                const line = lineOf(body, issue.quote);
                const canFix = !!issue.quote && !!issue.replacement && issue.replacement !== issue.quote && body.includes(issue.quote);
                return (
                  <div key={i} className={'gc-i rv-i s-' + issue.severity} aria-busy={busy === i}>
                    <p className="rv-tag">
                      <b>{KIND_LABEL[issue.kind] || issue.kind}</b>
                      {issue.severity === 'high' ? <span className="rv-hi">Important</span> : null}
                      {issue.where ? <span className="mute">· {issue.where}</span> : null}
                    </p>
                    <p className="gc-m">{issue.problem}</p>
                    {issue.quote ? <p className="gc-q">“{issue.quote}”</p> : null}
                    <p className="rv-sug">{issue.suggestion}</p>
                    <div className="gc-a">
                      {canFix ? (
                        <button type="button" className="btn sm pri" disabled={busy >= 0} onClick={() => apply(issue, i)}>
                          Change to “{issue.replacement.length > 40 ? issue.replacement.slice(0, 40) + '…' : issue.replacement}”
                        </button>
                      ) : null}
                      {line >= 0 ? (
                        <button type="button" className="linkbtn" onClick={() => onOpenLine(line)}>
                          Edit it
                        </button>
                      ) : null}
                      <button type="button" className="linkbtn" onClick={() => markDone(i)}>
                        {canFix ? 'Skip' : 'Done'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="mute small" style={{ margin: 0 }}>
              AI can be wrong, especially about game facts. Treat these as a second opinion.
            </p>
          </>
        ) : null}
      </div>
    </div>
  );
}
