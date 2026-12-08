'use client';
// Author options for one guide (spoiler-free reading, session log) and the session log itself.
import { useEffect, useState } from 'react';
import { deleteSession, sessionLog, setGuideOptions, type Session } from '../actions';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const hm = (d: Date) => `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
const minutes = (s: Session) => Math.round((+new Date(s.last_at) - +new Date(s.started_at)) / 60_000);
export const dur = (m: number) => (m < 5 ? 'a few min' : m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`);
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

export function sessionSummary(s: Session) {
  const bits: string[] = [];
  if (s.steps) bits.push(s.steps > 0 ? `+${plural(s.steps, 'step')}` : `${plural(s.steps, 'step')}`);
  if (s.missions > 0) bits.push(`+${plural(s.missions, 'mission')}`);
  if (s.items) bits.push(`+${plural(s.items, 'item')}`);
  if (s.images) bits.push(`+${plural(s.images, 'picture')}`);
  return bits.join(' · ') || 'Edits only';
}

export default function GuideOptions({
  guideId,
  spoilerFree,
  log,
  showLog,
  onChange,
  onClose,
  toast,
}: {
  guideId: string;
  spoilerFree: boolean;
  log: boolean;
  /** open straight on the log */
  showLog?: boolean;
  onChange: (o: { spoilerFree: boolean; log: boolean }) => void;
  onClose: () => void;
  toast: (m: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!log) return;
    let live = true;
    sessionLog(guideId).then((r) => {
      if (!live) return;
      if (r.error) setErr(r.error);
      else setSessions(r.sessions || []);
    });
    return () => {
      live = false;
    };
  }, [guideId, log]);

  async function set(key: 'spoiler_free' | 'session_log', v: boolean) {
    setBusy(true);
    const r = await setGuideOptions(guideId, { [key]: v });
    setBusy(false);
    if (r.error) return toast(r.error);
    onChange(key === 'spoiler_free' ? { spoilerFree: v, log } : { spoilerFree, log: v });
    toast(key === 'spoiler_free' ? (v ? 'Spoiler-free reading is on' : 'Spoiler-free reading is off') : v ? 'Session log is on: it starts with your next addition' : 'Session log is off');
  }

  async function remove(s: Session) {
    if (!confirm('Remove this session from your log? Your guide does not change.')) return;
    const r = await deleteSession(guideId, s.id);
    if (r.error) return toast(r.error);
    setSessions((all) => (all || []).filter((x) => x.id !== s.id));
  }

  const total = (sessions || []).reduce((n, s) => n + minutes(s), 0);
  // one heading per day
  const days: { label: string; list: Session[] }[] = [];
  for (const s of sessions || []) {
    const d = new Date(s.started_at);
    const label = `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
    const last = days[days.length - 1];
    if (last && last.label === label) last.list.push(s);
    else days.push({ label, list: [s] });
  }

  return (
    <div className="edmodal" role="dialog" aria-modal="true" aria-labelledby="go-h" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="edbox gopts">
        <div className="sheet-h">
          <b id="go-h">{showLog ? 'Session log' : 'Guide options'}</b>
          <button type="button" className="x" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        {showLog ? null : (
          <>
            <label className="gopt">
              <input type="checkbox" checked={spoilerFree} disabled={busy} onChange={(e) => set('spoiler_free', e.target.checked)} />
              <span>
                <b>Spoiler-free reading</b>
                <small>Readers only see the names and steps of missions they have reached. The next one opens when they finish the one before, or when they tap it.</small>
              </span>
            </label>
            <label className="gopt">
              <input type="checkbox" checked={log} disabled={busy} onChange={(e) => set('session_log', e.target.checked)} />
              <span>
                <b>Session log</b>
                <small>A private log of each time you play: how long, and the steps, missions, items and pictures you added. Only you can see it.</small>
              </span>
            </label>
          </>
        )}
        {log ? (
          <div className="slog">
            {err ? <p className="err small">{err}</p> : null}
            {sessions === null && !err ? <p className="mute small">Loading…</p> : null}
            {sessions && !sessions.length ? <p className="mute small">No sessions yet. The log starts with the next thing you add.</p> : null}
            {sessions && sessions.length ? (
              <>
                <p className="slog-total">
                  <b>{dur(total)}</b> over {plural(sessions.length, 'session')}
                </p>
                {days.map((d) => (
                  <div key={d.label} className="slog-day">
                    <h3>{d.label}</h3>
                    {d.list.map((s) => (
                      <div key={s.id} className="slog-row">
                        <span className="slog-t">
                          {hm(new Date(s.started_at))}–{hm(new Date(s.last_at))} · <b>{dur(minutes(s))}</b>
                        </span>
                        <span className="slog-w">{sessionSummary(s)}</span>
                        <button type="button" className="linkbtn" onClick={() => remove(s)} aria-label="Remove this session">
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                ))}
                <p className="mute small">Time runs from your first to your last addition. A break of 45 minutes starts a new session.</p>
              </>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
