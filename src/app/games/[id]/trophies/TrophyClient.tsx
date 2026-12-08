'use client';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';
import { toggleEntry, type Link as StepLink } from '@/lib/compendium';
import type { EntryInfo, Grade } from '@/lib/types';
import { trophiesChanged } from '@/lib/ping-actions';
import { GRADES, GRADE_LABEL, localTrophyKey, parseTrophies, trophyKey } from '@/lib/trophies';

type Trophy = EntryInfo & { mine: boolean };
const read = <T,>(k: string, d: T): T => {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : d;
  } catch {
    return d;
  }
};
const write = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {}
};

export function GradeBadge({ g }: { g?: Grade | null }) {
  const grade = g || 'bronze';
  return (
    <span className={`tgrade ${grade}`} title={GRADE_LABEL[grade]} aria-label={GRADE_LABEL[grade]}>
      🏆
    </span>
  );
}

export default function TrophyClient({
  game,
  section,
  trophies,
  linked,
  collected,
  userId,
  crumb,
}: {
  game: { id: string; name: string };
  section: { id: string; mine: boolean; total: number } | null;
  trophies: Trophy[];
  linked: Record<string, StepLink[]>;
  collected: string[];
  userId?: string;
  crumb: ReactNode;
}) {
  const router = useRouter();
  const signedIn = !!userId;
  const [got, setGot] = useState(() => new Set(collected));
  const [show, setShow] = useState<'all' | 'missable' | 'left'>('all');
  const [revealed, setRevealed] = useState<Set<string>>(() => new Set());
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Trophy | null>(null);
  const [msg, setMsg] = useState('');

  // not signed in: ticks in this browser, plus linked guide steps ticked in this browser
  useEffect(() => {
    if (signedIn) return;
    const mine = new Set(read<string[]>(localTrophyKey(game.id), []));
    for (const t of trophies) {
      for (const l of linked[t.key] || []) if (read<string[]>('wm:p:' + l.gid, []).includes(l.cid)) mine.add(t.key);
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage, read after hydration
    setGot(mine);
  }, [signedIn, game.id, trophies, linked]);

  const entries = useMemo(() => Object.fromEntries(trophies.map((t) => [t.key, t])), [trophies]);
  const total = section?.total || trophies.length;
  const n = trophies.filter((t) => got.has(t.key)).length;
  const pct = total ? Math.round((n / total) * 100) : 0;
  const byGrade = GRADES.map((g) => [g, trophies.filter((t) => (t.grade || 'bronze') === g).length] as const).filter(([, c]) => c);
  const missables = trophies.filter((t) => t.missable).length;
  const list = trophies.filter((t) => (show === 'missable' ? t.missable : show === 'left' ? !got.has(t.key) : true));

  async function toggle(t: Trophy) {
    const on = !got.has(t.key);
    const next = new Set(got);
    if (on) next.add(t.key);
    else next.delete(t.key);
    setGot(next);
    if (!signedIn) {
      const mine = new Set(read<string[]>(localTrophyKey(game.id), []));
      if (on) mine.add(t.key);
      else mine.delete(t.key);
      write(localTrophyKey(game.id), [...mine]);
      // keep the walkthrough in step: the linked steps tick (or untick) too
      for (const l of linked[t.key] || []) {
        const p = new Set(read<string[]>('wm:p:' + l.gid, []));
        if (on) p.add(l.cid);
        else p.delete(l.cid);
        write('wm:p:' + l.gid, [...p]);
      }
      return;
    }
    try {
      await toggleEntry(supabaseBrowser(), { entries, linked }, t.key, on);
    } catch (e) {
      setGot(got);
      setMsg('Could not save: ' + (e as Error).message);
    }
  }

  return (
    <>
      <section className="ghead">
        <div className="wrap">
          {crumb}
          <h1>{game.name} trophies</h1>
          <p className="mute" style={{ margin: 0, maxWidth: '66ch' }}>
            Tick trophies here or in the walkthrough: a trophy linked to a guide step ticks itself when you tick the step.
            {missables ? ` ${missables} can be missed, so they are flagged.` : ''}
          </p>
          {trophies.length ? (
            <>
              <div className="tcounts">
                {byGrade.map(([g, c]) => (
                  <span key={g}>
                    <GradeBadge g={g} /> {c} {GRADE_LABEL[g]}
                  </span>
                ))}
                {section?.total && section.total > trophies.length ? <span className="mute">{section.total - trophies.length} not added yet</span> : null}
              </div>
              <div className="prog">
                <div className="bar">
                  <b style={{ width: `${pct}%` }} />
                </div>
                <span>
                  {n} of {total} · {pct}%
                </span>
              </div>
              {!signedIn ? (
                <p className="note" style={{ margin: '10px 0 0' }}>
                  Your ticks are saved in this browser. <Link href={`/login?next=/games/${game.id}/trophies`}>Sign in</Link> to keep them on every device.
                </p>
              ) : null}
            </>
          ) : null}
        </div>
      </section>

      <section className="wrap tro">
        {msg ? (
          <p className={/^Could not|database/.test(msg) ? 'err danger' : 'tmsg'} role="status">
            {msg}
          </p>
        ) : null}
        {trophies.length ? (
          <div className="chips" role="group" aria-label="Show">
            <button type="button" className="chip" aria-pressed={show === 'all'} onClick={() => setShow('all')}>
              All · {trophies.length}
            </button>
            {missables ? (
              <button type="button" className="chip" aria-pressed={show === 'missable'} onClick={() => setShow('missable')}>
                ⚠ Missable · {missables}
              </button>
            ) : null}
            <button type="button" className="chip" aria-pressed={show === 'left'} onClick={() => setShow('left')}>
              Not earned · {trophies.length - n}
            </button>
          </div>
        ) : null}

        <ul className="tlist">
          {list.map((t) => {
            const on = got.has(t.key);
            const hide = t.secret && !on && !revealed.has(t.key);
            const steps = linked[t.key] || [];
            return (
              <li key={t.key} className={`trow${on ? ' on' : ''}`}>
                <label className="tcheck">
                  <input type="checkbox" checked={on} onChange={() => toggle(t)} aria-label={`${hide ? 'Hidden trophy' : t.name}: earned`} />
                </label>
                <GradeBadge g={t.grade} />
                <div className="tbody">
                  {hide ? (
                    <button type="button" className="tsecret" onClick={() => setRevealed(new Set(revealed).add(t.key))}>
                      <b>Hidden trophy</b>
                      <span>Tap to show it (story spoiler)</span>
                    </button>
                  ) : (
                    <>
                      <b className="tname">
                        {t.name}
                        {t.missable ? <em className="tmiss">⚠ Missable</em> : null}
                      </b>
                      {t.note ? <span className="tdesc">{t.note}</span> : null}
                      {t.location ? <span className="ttip">💡 {t.location}</span> : null}
                      {steps.length ? (
                        <span className="tsteps">
                          In the walkthrough:{' '}
                          {steps.slice(0, 3).map((l, i) => (
                            <span key={l.gid + l.cid}>
                              {i ? ' · ' : ''}
                              <Link href={`/guides/${l.gid}#${l.cid}`}>{l.text}</Link>
                            </span>
                          ))}
                        </span>
                      ) : null}
                    </>
                  )}
                </div>
                {t.mine ? (
                  <button type="button" className="btn sm" onClick={() => setEditing(t)}>
                    Edit
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
        {trophies.length && !list.length ? <p className="mute">{show === 'left' ? 'All earned. Congratulations!' : 'Nothing here.'}</p> : null}

        {!trophies.length ? (
          <div className="empty">
            <p>
              <b>No trophy list for {game.name} yet.</b>
            </p>
            <p className="mute small">Open the game&apos;s trophy screen on your console and add them here. Anyone signed in can add trophies.</p>
          </div>
        ) : null}
        <div className="tadd">
          {signedIn ? (
            <button type="button" className={trophies.length ? 'btn' : 'btn pri'} onClick={() => setAdding(true)}>
              ＋ Add trophies
            </button>
          ) : (
            <Link className="btn" href={`/login?next=/games/${game.id}/trophies`}>
              Sign in to add trophies
            </Link>
          )}
          <span className="mute small">Guide writers: link a step to a trophy with its tag, shown when you tap Edit on a trophy you added.</span>
        </div>
      </section>

      {adding ? (
        <AddTrophies
          game={game}
          section={section}
          taken={new Set(trophies.map((t) => t.key))}
          onClose={() => setAdding(false)}
          onDone={(m) => {
            setAdding(false);
            setMsg(m);
            router.refresh();
          }}
        />
      ) : null}
      {editing ? (
        <EditTrophy
          t={editing}
          section={section}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}

/** The trophy list category for a game, made on first use. */
async function ensureSection(gameId: string, section: { id: string } | null): Promise<string> {
  if (section) return section.id;
  const sb = supabaseBrowser();
  const { data: same } = await sb.from('compendium_sections').select('id').eq('game_id', gameId).eq('kind', 'trophies').maybeSingle();
  if (same) return same.id;
  const { data, error } = await sb.from('compendium_sections').insert({ game_id: gameId, name: 'Trophies', kind: 'trophies', position: 1000 }).select('id').single();
  if (error) throw new Error(/kind/.test(error.message) ? 'The site database needs its latest update (migration 1500) first.' : error.message);
  return data.id;
}

function AddTrophies({ game, section, taken, onClose, onDone }: { game: { id: string }; section: { id: string } | null; taken: Set<string>; onClose: () => void; onDone: (m: string) => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const parsed = useMemo(() => parseTrophies(text), [text]);
  const counts = GRADES.map((g) => [g, parsed.filter((p) => p.grade === g).length] as const).filter(([, c]) => c);

  async function save() {
    setBusy(true);
    setErr('');
    try {
      const sid = await ensureSection(game.id, section);
      const sb = supabaseBrowser();
      const { data: all } = await sb.from('compendium_entries').select('key,name,section_id').eq('game_id', game.id);
      const keys = new Set([...taken, ...(all || []).map((e: { key: string }) => e.key)]);
      const have = new Set((all || []).filter((e: { section_id: string }) => e.section_id === sid).map((e: { name: string }) => e.name.toLowerCase()));
      const rows = parsed
        .filter((p) => !have.has(p.name.toLowerCase()))
        .map((p) => ({ section_id: sid, game_id: game.id, key: trophyKey(p.name, keys), name: p.name, note: p.note, grade: p.grade, missable: p.missable, secret: p.secret }));
      if (rows.length) {
        const { error } = await sb.from('compendium_entries').insert(rows);
        if (error) throw new Error(error.message);
      }
      if (rows.length) trophiesChanged(game.id).catch(() => {});
      const skipped = parsed.length - rows.length;
      onDone(`Added ${rows.length} troph${rows.length === 1 ? 'y' : 'ies'}.${skipped ? ` ${skipped} already on the list.` : ''}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="edmodal" role="dialog" aria-modal="true" aria-label="Add trophies" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="edbox">
        <div className="sheet-h">
          <b>Add trophies</b>
          <button type="button" className="x" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <p className="small mute" style={{ marginTop: 0 }}>
          One trophy per line: <b>Name - what it says</b>. Add <b>(gold)</b>, <b>(silver)</b> or <b>(platinum)</b> (bronze if none), <b>[missable]</b> and <b>[hidden]</b> for story spoilers. A line with only a grade, like <b>Gold</b>, applies to the lines under it.
        </p>
        <textarea
          className="tpaste"
          rows={9}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={'Top of the World - Unlock all other trophies (platinum)\nFirst Steps - Complete the first mission\nCollector - Find every hidden item (gold) [missable]\nThe Twist - Finish the final mission [hidden]'}
        />
        {parsed.length ? (
          <p className="small">
            {parsed.length} troph{parsed.length === 1 ? 'y' : 'ies'}: {counts.map(([g, c]) => `${c} ${GRADE_LABEL[g]}`).join(', ')}
            {parsed.some((p) => p.missable) ? `, ${parsed.filter((p) => p.missable).length} missable` : ''}
            {parsed.some((p) => p.secret) ? `, ${parsed.filter((p) => p.secret).length} hidden` : ''}
          </p>
        ) : null}
        {err ? <p className="err danger">{err}</p> : null}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn pri" disabled={busy || !parsed.length} onClick={save}>
            {busy ? 'Adding…' : `Add ${parsed.length || ''}`}
          </button>
        </div>
      </div>
    </div>
  );
}

function EditTrophy({ t, section, onClose, onDone }: { t: Trophy; section: { id: string; mine: boolean; total: number } | null; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ name: t.name, note: t.note, location: t.location, grade: (t.grade || 'bronze') as Grade, missable: !!t.missable, secret: !!t.secret });
  const [total, setTotal] = useState(section?.total ? String(section.total) : '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function save() {
    setBusy(true);
    const sb = supabaseBrowser();
    const { error } = await sb.from('compendium_entries').update({ name: f.name.trim().slice(0, 120) || t.name, note: f.note.trim().slice(0, 500), location: f.location.trim().slice(0, 500), grade: f.grade, missable: f.missable, secret: f.secret }).eq('id', t.id);
    if (!error && section?.mine) {
      const n = Math.floor(Number(total));
      await sb.from('compendium_sections').update({ totals: n > 0 && n < 1000 ? { '': n } : {} }).eq('id', section.id);
    }
    if (error) {
      setErr(error.message);
      setBusy(false);
    } else onDone();
  }
  async function remove() {
    if (!confirm(`Delete “${t.name}”?`)) return;
    setBusy(true);
    const { error } = await supabaseBrowser().from('compendium_entries').delete().eq('id', t.id);
    if (error) {
      setErr(error.message);
      setBusy(false);
    } else onDone();
  }

  return (
    <div className="edmodal" role="dialog" aria-modal="true" aria-label="Edit trophy" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="edbox tedit">
        <div className="sheet-h">
          <b>Edit trophy</b>
          <button type="button" className="x" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <label>
          Name
          <input value={f.name} maxLength={120} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </label>
        <label>
          What the trophy says
          <input value={f.note} maxLength={500} onChange={(e) => setF({ ...f, note: e.target.value })} />
        </label>
        <label>
          Tips: how to get it
          <textarea rows={3} value={f.location} maxLength={500} onChange={(e) => setF({ ...f, location: e.target.value })} />
        </label>
        <div className="seg" role="group" aria-label="Grade">
          {GRADES.map((g) => (
            <button key={g} type="button" aria-pressed={f.grade === g} onClick={() => setF({ ...f, grade: g })}>
              {GRADE_LABEL[g]}
            </button>
          ))}
        </div>
        <label className="tinline">
          <input type="checkbox" checked={f.missable} onChange={(e) => setF({ ...f, missable: e.target.checked })} /> Missable
        </label>
        <label className="tinline">
          <input type="checkbox" checked={f.secret} onChange={(e) => setF({ ...f, secret: e.target.checked })} /> Hidden trophy (story spoiler)
        </label>
        {section?.mine ? (
          <label>
            How many trophies the game has in all
            <input inputMode="numeric" value={total} onChange={(e) => setTotal(e.target.value.replace(/\D/g, '').slice(0, 3))} placeholder="55" />
          </label>
        ) : null}
        <p className="small mute">
          Link a walkthrough step to it with <code>@entry({t.key})</code>
        </p>
        {err ? <p className="err danger">{err}</p> : null}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between' }}>
          <button type="button" className="btn danger" disabled={busy} onClick={remove}>
            Delete
          </button>
          <button type="button" className="btn pri" disabled={busy} onClick={save}>
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
