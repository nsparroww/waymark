'use client';
// "Check my guide": spelling, common slips and compendium tidy-ups, each with a one-tap fix.
import { useEffect, useMemo, useState } from 'react';
import { checkGuide, GROUP_LABEL, type CheckEntry, type EntryPatch, type Fix, type Group, type Issue, type Speller, type TotalSet } from '@/lib/checker';
import { loadSpeller } from '@/lib/speller';
import { saveTotal } from '@/lib/counts';
import { supabaseBrowser } from '@/lib/supabase/client';
import type { Totals } from '@/lib/entries';

const IGNORE_KEY = 'wm:spell-ignore';
const ORDER: Group[] = ['spelling', 'writing', 'compendium', 'structure', 'extras'];

export default function GuideCheck({
  body,
  entries,
  totals,
  sections,
  hasMap,
  gameName,
  onSaveBody,
  onEntryPatched,
  onTotals,
  onOpenLine,
  onEditEntry,
  onClose,
}: {
  body: string;
  entries: CheckEntry[];
  totals: Record<string, Totals>;
  sections: { id: string; name: string; mine?: boolean }[];
  hasMap: boolean;
  gameName: string;
  onSaveBody: (next: string, msg: string) => Promise<boolean>;
  onEntryPatched: (id: string, patch: EntryPatch) => void;
  onTotals: (sectionId: string, t: Totals) => void;
  onOpenLine: (line: number) => void;
  onEditEntry: (key: string) => void;
  onClose: () => void;
}) {
  const [speller, setSpeller] = useState<Speller | null>(null);
  const [spellErr, setSpellErr] = useState('');
  const [ignore, setIgnore] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(IGNORE_KEY) || '[]');
    } catch {
      return [];
    }
  });
  const [skipped, setSkipped] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    loadSpeller().then(setSpeller, () => setSpellErr('The spell checker could not load. The other checks still work.'));
  }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [onClose]);

  const issues = useMemo(() => checkGuide({ body, entries, totals, sections, hasMap, gameName, speller, ignore }).filter((i) => !skipped.has(i.id)), [body, entries, totals, sections, hasMap, gameName, speller, ignore, skipped]);
  const byGroup = useMemo(() => ORDER.map((g) => [g, issues.filter((i) => i.group === g)] as const).filter(([, l]) => l.length), [issues]);
  const main = issues.filter((i) => i.group !== 'extras').length;

  function addWord(w: string) {
    const next = [...new Set([...ignore, w.toLowerCase()])];
    setIgnore(next);
    localStorage.setItem(IGNORE_KEY, JSON.stringify(next));
  }

  async function patchEntry(id: string, patch: EntryPatch): Promise<string | null> {
    const { data, error } = await supabaseBrowser().from('compendium_entries').update(patch).eq('id', id).select('id');
    if (error) return /num|column|schema/i.test(error.message) ? 'The site database needs its latest update (migration 0900) first.' : error.message;
    if (!data?.length) return 'Only the person who added this entry can change it.';
    onEntryPatched(id, patch);
    return null;
  }

  async function setTotals(list: TotalSet[]): Promise<string | null> {
    const cur: Record<string, Totals> = { ...totals };
    for (const t of list) {
      const res = await saveTotal(t.sectionId, cur[t.sectionId] || {}, t.key, t.n);
      if (typeof res === 'string') return res;
      cur[t.sectionId] = res;
      onTotals(t.sectionId, res);
    }
    return null;
  }

  async function run(issue: Issue, fix: Fix) {
    if (busy) return;
    setBusy(issue.id);
    setErr('');
    try {
      let e: string | null = null;
      if (fix.kind === 'body') {
        const next = fix.apply(body);
        if (next !== body) await onSaveBody(next, 'Fixed');
      } else if (fix.kind === 'entry') {
        e = (await patchEntry(fix.id, fix.patch)) || (fix.totals?.length ? await setTotals(fix.totals) : null);
      } else if (fix.kind === 'total') {
        e = await setTotals([{ sectionId: fix.sectionId, key: fix.key, n: fix.n }]);
      } else {
        // totals first: if the database is not ready, nothing changes
        e = await setTotals(fix.totals);
        if (!e) {
          const res = await Promise.all(fix.entries.map((x) => patchEntry(x.id, x.patch)));
          const bad = res.filter(Boolean);
          if (bad.length) e = `${fix.entries.length - bad.length} of ${fix.entries.length} moved. ${bad[0]}`;
        }
      }
      if (e) setErr(e);
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="edmodal" role="dialog" aria-modal="true" aria-labelledby="gc-h" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="edbox gcheck">
        <div className="sheet-h">
          <b id="gc-h">Check my guide</b>
          <button type="button" className="x" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <p className="mute small" style={{ margin: 0 }}>
          {!speller && !spellErr ? 'Loading the spell checker… ' : ''}
          {main ? `${main} thing${main === 1 ? '' : 's'} to look at.` : 'Nothing to fix. Nice and clean.'} Fixes save right away.
        </p>
        {spellErr ? <p className="err small">{spellErr}</p> : null}
        {err ? (
          <p className="err danger" role="alert">
            {err}
          </p>
        ) : null}
        <div className="gc-list">
          {byGroup.map(([g, list]) => {
            const items = list.map((i) => (
              <div key={i.id} className={'gc-i g-' + g} aria-busy={busy === i.id}>
                <p className="gc-m">{i.msg}</p>
                {i.quote ? <p className="gc-q">{i.quote}</p> : null}
                <div className="gc-a">
                  {i.fixes.map((f, k) => (
                    <button key={k} type="button" className={'btn sm' + (k === 0 ? ' pri' : '')} disabled={!!busy} onClick={() => run(i, f)}>
                      {f.label}
                    </button>
                  ))}
                  {i.word ? (
                    <button type="button" className="btn sm" onClick={() => addWord(i.word!)} title="Never flag this word again">
                      It is right, add “{i.word}”
                    </button>
                  ) : null}
                  {i.line != null ? (
                    <button type="button" className="linkbtn" onClick={() => onOpenLine(i.line!)}>
                      Edit it
                    </button>
                  ) : i.entry ? (
                    <button type="button" className="linkbtn" onClick={() => onEditEntry(i.entry!)}>
                      Edit entry
                    </button>
                  ) : null}
                  <button type="button" className="linkbtn" onClick={() => setSkipped((s) => new Set(s).add(i.id))}>
                    Skip
                  </button>
                </div>
              </div>
            ));
            return g === 'extras' ? (
              <details key={g} className="gc-g">
                <summary>
                  {GROUP_LABEL[g]} <span className="mute">· {list.length}</span>
                </summary>
                {items}
              </details>
            ) : (
              <section key={g} className="gc-g">
                <h3>
                  {GROUP_LABEL[g]} <span className="mute">· {list.length}</span>
                </h3>
                {items}
              </section>
            );
          })}
        </div>
        {ignore.length ? (
          <p className="mute small" style={{ margin: 0 }}>
            Your words: {ignore.join(', ')}{' '}
            <button
              type="button"
              className="linkbtn"
              onClick={() => {
                setIgnore([]);
                localStorage.removeItem(IGNORE_KEY);
              }}
            >
              Clear
            </button>
          </p>
        ) : null}
      </div>
    </div>
  );
}
