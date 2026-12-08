'use client';
// Bulk edit for the compendium: change many of your own entries at once.
import { useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { cleanDetails } from '@/lib/entries';
import type { EntryInfo } from '@/lib/types';

type Act = '' | 'section' | 'sub' | 'location' | 'detail' | 'unverified' | 'verified' | 'delete';

export default function BulkBar({
  sections,
  subs,
  section,
  shown,
  picked,
  setPicked,
  onDone,
  onError,
  onClose,
}: {
  sections: { id: string; name: string }[];
  subs: string[];
  section: string;
  /** keys of your entries visible with the current filters, for Select all */
  shown: string[];
  picked: EntryInfo[];
  setPicked: (s: Set<string>) => void;
  onDone: (msg: string, movedTo?: string) => void;
  onError: (m: string) => void;
  onClose: () => void;
}) {
  const [act, setAct] = useState<Act>('');
  const [val, setVal] = useState('');
  const [val2, setVal2] = useState('');
  const [busy, setBusy] = useState(false);
  const n = picked.length;
  const ids = picked.map((e) => e.id);
  const allShown = shown.length > 0 && shown.every((k) => picked.some((e) => e.key === k));

  function choose(a: Act) {
    setAct(a);
    setVal(a === 'section' ? sections.find((s) => s.id !== section)?.id || '' : '');
    setVal2('');
  }

  async function run() {
    if (!n || busy) return;
    const sb = supabaseBrowser();
    let patch: Record<string, unknown> | null = null;
    if (act === 'section') patch = { section_id: val };
    if (act === 'sub') patch = { category: val.trim().slice(0, 60) };
    if (act === 'location') patch = { location: val.trim().slice(0, 200) };
    if (act === 'unverified') patch = { unverified: true };
    if (act === 'verified') patch = { unverified: false };
    setBusy(true);
    try {
      if (act === 'delete') {
        if (!confirm(`Delete ${n} entr${n === 1 ? 'y' : 'ies'} from the compendium?\n\nGuide steps that link to them will show them as unknown entries.`)) return;
        const { error, count } = await sb.from('compendium_entries').delete({ count: 'exact' }).in('id', ids);
        if (error) return onError(error.message);
        return onDone(count === n ? '' : `Deleted ${count ?? 0} of ${n}. You can only delete entries you added.`);
      }
      if (act === 'detail') {
        const k = val.trim().slice(0, 40),
          v = val2.trim().slice(0, 200);
        if (!k || !v) return onError('Fill in both the label and the value.');
        const res = await Promise.all(
          picked.map((e) => {
            const details = cleanDetails([...(e.details || []).filter((d) => d.k.toLowerCase() !== k.toLowerCase()), { k, v }]);
            return sb.from('compendium_entries').update({ details }).eq('id', e.id).select('id');
          }),
        );
        const bad = res.find((r) => r.error);
        if (bad?.error) return onError(bad.error.message);
        const done = res.filter((r) => r.data?.length).length;
        return onDone(done === n ? '' : `Updated ${done} of ${n}.`);
      }
      if (!patch) return;
      if (act === 'section' && !val) return onError('Pick a category.');
      const { data, error } = await sb.from('compendium_entries').update(patch).in('id', ids).select('id');
      if (error) return onError(error.message);
      const done = data?.length ?? 0;
      onDone(done === n ? '' : `Updated ${done} of ${n}. You can only change entries you added.`, act === 'section' ? val : undefined);
    } finally {
      setBusy(false);
    }
  }

  const ready = n > 0 && act && (act === 'detail' ? val.trim() && val2.trim() : act === 'section' ? !!val : true);
  const verb: Record<Exclude<Act, ''>, string> = { section: 'Move', sub: val.trim() ? 'Set sub-category' : 'Clear sub-category', location: val.trim() ? 'Set where' : 'Clear where', detail: 'Add detail', unverified: 'Mark unverified', verified: 'Mark confirmed', delete: 'Delete' };

  return (
    <div className="bulkbar" role="region" aria-label="Edit selected entries">
      <div className="bulk-h">
        <b>{n ? `${n} selected` : 'Tap entries to select them'}</b>
        <button type="button" className="linkbtn" onClick={() => setPicked(new Set(allShown ? [] : shown))}>
          {allShown ? 'Select none' : `Select all ${shown.length}`}
        </button>
        <button type="button" className="linkbtn" onClick={onClose} style={{ marginLeft: 'auto' }}>
          Done
        </button>
      </div>
      <div className="bulk-f">
        <select value={act} onChange={(e) => choose(e.target.value as Act)} aria-label="What to change">
          <option value="">Change…</option>
          <option value="section">Move to category</option>
          <option value="sub">Set sub-category</option>
          <option value="location">Set where to find it</option>
          <option value="detail">Add a detail (Style, Price…)</option>
          <option value="unverified">Mark unverified</option>
          <option value="verified">Mark confirmed</option>
          <option value="delete">Delete</option>
        </select>
        {act === 'section' ? (
          <select value={val} onChange={(e) => setVal(e.target.value)} aria-label="Category">
            {sections
              .filter((s) => s.id !== section)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </select>
        ) : null}
        {act === 'sub' ? (
          <>
            <input type="text" value={val} onChange={(e) => setVal(e.target.value)} placeholder="Sub-category, empty to clear" maxLength={60} list="bulk-subs" />
            <datalist id="bulk-subs">
              {subs.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </>
        ) : null}
        {act === 'location' ? <input type="text" value={val} onChange={(e) => setVal(e.target.value)} placeholder="Where, empty to clear" maxLength={200} /> : null}
        {act === 'detail' ? (
          <>
            <input type="text" value={val} onChange={(e) => setVal(e.target.value)} placeholder="Label, e.g. Price" maxLength={40} />
            <input type="text" value={val2} onChange={(e) => setVal2(e.target.value)} placeholder="Value, e.g. $2,500" maxLength={200} />
          </>
        ) : null}
        {act ? (
          <button type="button" className={'btn ' + (act === 'delete' ? 'danger-t' : 'pri')} disabled={!ready || busy} onClick={run}>
            {busy ? 'Saving…' : `${verb[act]}${n ? ` (${n})` : ''}`}
          </button>
        ) : null}
      </div>
    </div>
  );
}
