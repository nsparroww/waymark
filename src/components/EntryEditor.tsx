'use client';
/* eslint-disable @next/next/no-img-element -- pictures are user uploads served straight from Supabase storage */
// Edit (or delete) a compendium entry you created: name, category, sub-category, where, notes,
// a picture and any extra details (style, era, price…). Saves straight to Supabase; RLS only
// lets the entry's creator change it.
import { useEffect, useRef, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { uploadImage } from '@/lib/upload';
import { mediaUrl } from '@/lib/media';
import { cleanDetails, cleanTotals, DETAIL_IDEAS, entryFields, type Totals } from '@/lib/entries';
import { saveTotal } from '@/lib/counts';
import { useKeyboard } from '@/lib/useKeyboard';
import type { Detail } from '@/lib/types';
import type { GameMap, MapPin } from '@/components/MapView';
import PlacePin, { savePin, type Spot } from '@/components/PlacePin';

export type EditEntry = {
  id: string;
  key: string;
  name: string;
  category: string;
  location: string;
  note: string;
  sectionId: string;
  unverified?: boolean;
  image?: string | null;
  details?: Detail[];
  num?: number | null;
  x?: number | null;
  y?: number | null;
};

export const rowToEditEntry = (e: Record<string, unknown>): EditEntry => ({
  id: e.id as string,
  key: e.key as string,
  name: e.name as string,
  category: (e.category as string) || '',
  location: (e.location as string) || '',
  note: (e.note as string) || '',
  sectionId: e.section_id as string,
  unverified: !!e.unverified,
  x: (e.map_x as number | null) ?? null,
  y: (e.map_y as number | null) ?? null,
  ...entryFields(e),
});

export default function EntryEditor({
  entry,
  userId,
  sections,
  subcats,
  onSaved,
  onDeleted,
  onClose,
  deleteNote,
  map,
  pins = [],
  onTotals,
}: {
  entry: EditEntry;
  userId: string;
  sections: { id: string; name: string }[];
  /** sub-categories already used, by category id, for suggestions */
  subcats: Record<string, string[]>;
  onSaved: (e: EditEntry) => void;
  onDeleted: (e: EditEntry) => void;
  onClose: () => void;
  deleteNote?: string;
  /** the game's map, to place or move the entry's pin */
  map?: GameMap | null;
  /** other pins, shown while placing */
  pins?: MapPin[];
  /** a category's totals changed (the "out of" box) */
  onTotals?: (sectionId: string, totals: Totals) => void;
}) {
  useKeyboard();
  const [f, setF] = useState({ ...entry, details: entry.details?.length ? entry.details : [] });
  const [num, setNum] = useState(entry.num ? String(entry.num) : '');
  // "out of": the total of the entry's group (its sub-category's own total, else the whole category's)
  const [totals, setTotals] = useState<Totals | null>(null);
  const [outOf, setOutOf] = useState('');
  const [outEdited, setOutEdited] = useState(false);
  const sub = f.category.trim();
  const totalKey = (t: Totals) => (sub && (t[sub] || !t['']) ? sub : '');
  const curTotal = totals ? totals[totalKey(totals)] || null : null;
  useEffect(() => {
    let live = true;
    supabaseBrowser()
      .from('compendium_sections')
      .select('*')
      .eq('id', f.sectionId)
      .maybeSingle()
      .then(({ data }: { data: Record<string, unknown> | null }) => {
        if (live) setTotals(cleanTotals(data?.totals));
      });
    return () => {
      live = false;
    };
  }, [f.sectionId]);
  // typing "3/26" in the number box fills both boxes
  const typeNum = (v: string) => {
    const m = v.match(/^\s*(\d*)\s*[/|]\s*(\d*)/);
    if (m) {
      setNum(m[1].slice(0, 5));
      setOutOf(m[2].slice(0, 5));
      setOutEdited(true);
    } else setNum(v.replace(/[^\d]/g, '').slice(0, 5));
  };
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [picking, setPicking] = useState(false);
  const start: Spot | null = entry.x != null && entry.y != null ? { x: entry.x, y: entry.y } : null;
  const [spot, setSpot] = useState<Spot | null>(start);
  const moved = spot?.x !== start?.x || spot?.y !== start?.y;
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (p: Partial<typeof f>) => setF((c) => ({ ...c, ...p }));
  const setDetail = (i: number, p: Partial<Detail>) => set({ details: f.details.map((d, j) => (j === i ? { ...d, ...p } : d)) });

  async function pickPhoto(files: FileList | null) {
    const file = files?.[0];
    if (fileRef.current) fileRef.current.value = '';
    if (!file) return;
    setBusy(true);
    setErr('');
    try {
      const { path } = await uploadImage(userId, file, 1400);
      set({ image: path });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function save(ev: React.FormEvent) {
    ev.preventDefault();
    const name = f.name.trim();
    if (!name) return setErr('Give the entry a name.');
    const n = num.trim() ? Math.floor(Number(num)) : null;
    if (n !== null && !(n > 0 && n < 100000)) return setErr('The number must be a whole number, like 12.');
    const shown = outEdited ? outOf : curTotal ? String(curTotal) : '';
    const total = shown.trim() ? Math.floor(Number(shown)) : null;
    if (total !== null && !(total > 0 && total < 100000)) return setErr('“Out of” must be a whole number, like 26.');
    if (total !== null && n !== null && n > total) return setErr(`The number (${n}) is bigger than the total (${total}).`);
    setBusy(true);
    setErr('');
    const { data, error } = await supabaseBrowser()
      .from('compendium_entries')
      .update({
        name: name.slice(0, 120),
        section_id: f.sectionId,
        category: f.category.trim().slice(0, 60),
        location: f.location.trim().slice(0, 200),
        note: f.note.trim().slice(0, 300),
        unverified: !!f.unverified,
        image: f.image || null,
        details: cleanDetails(f.details),
        // only sent when changed, so the editor still works before migration 0900
        ...(n !== (entry.num ?? null) ? { num: n } : {}),
      })
      .eq('id', entry.id)
      .select('*')
      .maybeSingle();
    if (error) {
      setBusy(false);
      return setErr(/column|schema/i.test(error.message) ? `The database needs the latest update (migration ${/num/.test(error.message) ? '0900' : '0600'}) first.` : error.message);
    }
    if (!data) {
      setBusy(false);
      return setErr('Only the person who added this entry can change it.');
    }
    let row = data;
    if (moved) {
      const pinErr = await savePin(entry.id, spot);
      if (pinErr) {
        setBusy(false);
        return setErr(pinErr);
      }
      row = { ...data, map_x: spot?.x ?? null, map_y: spot?.y ?? null };
    }
    // the total belongs to the category (or sub-category), shared by every entry in it
    if (outEdited && totals && total !== curTotal) {
      const res = await saveTotal(f.sectionId, totals, totalKey(totals), total);
      if (typeof res === 'string') {
        setBusy(false);
        return setErr(`${res} The entry itself was saved.`);
      }
      onTotals?.(f.sectionId, res);
    }
    setBusy(false);
    onSaved(rowToEditEntry(row));
  }

  async function remove() {
    if (!confirm(`Delete “${entry.name}” from the compendium?${deleteNote ? '\n\n' + deleteNote : ''}`)) return;
    setBusy(true);
    const { error, count } = await supabaseBrowser().from('compendium_entries').delete({ count: 'exact' }).eq('id', entry.id);
    setBusy(false);
    if (error) return setErr(error.message);
    if (!count) return setErr('Only the person who added this entry can delete it.');
    onDeleted(entry);
  }

  const subs = subcats[f.sectionId] || [];
  return (
    <div className="edmodal" role="dialog" aria-modal="true" aria-label={`Edit ${entry.name}`} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form className="edbox" onSubmit={save}>
        <div className="sheet-h">
          <b>Edit compendium entry</b>
          <button type="button" className="x" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        {err ? (
          <p className="err danger" role="alert">
            {err}
          </p>
        ) : null}
        <label className="edf">
          <span>Name</span>
          <input type="text" value={f.name} onChange={(e) => set({ name: e.target.value })} maxLength={120} />
        </label>
        <div className="edrow">
          <label className="edf">
            <span>Category</span>
            <select value={f.sectionId} onChange={(e) => set({ sectionId: e.target.value })}>
              {sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="edf">
            <span>Sub-category (optional)</span>
            <input type="text" value={f.category} onChange={(e) => set({ category: e.target.value })} maxLength={60} list="ed-subs" placeholder="e.g. Pistols" />
            <datalist id="ed-subs">
              {subs.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </label>
        </div>
        <div className="edrow edrow2">
          <label className="edf">
            <span>Number</span>
            <input type="text" inputMode="numeric" value={num} onChange={(e) => typeNum(e.target.value)} placeholder="e.g. 3" />
          </label>
          <label className="edf">
            <span>Out of</span>
            <input
              type="text"
              inputMode="numeric"
              value={outEdited ? outOf : curTotal ? String(curTotal) : ''}
              onChange={(e) => {
                setOutOf(e.target.value.replace(/[^\d]/g, '').slice(0, 5));
                setOutEdited(true);
              }}
              placeholder="e.g. 26"
            />
          </label>
        </div>
        <p className="edhint">
          Shows as {num ? num : 'n'}/{(outEdited ? outOf : curTotal) || 'total'}. “Out of” is shared by every item in {sub ? `“${sub}”` : 'this category'}. Leave the number empty to count in the order you add them.
        </p>
        <label className="edf">
          <span>Where to find it</span>
          <input type="text" value={f.location} onChange={(e) => set({ location: e.target.value })} maxLength={200} />
        </label>
        <label className="edf">
          <span>Notes</span>
          <textarea rows={2} value={f.note} onChange={(e) => set({ note: e.target.value })} maxLength={300} />
        </label>

        {map ? (
          <div className="edf">
            <span>On the map</span>
            <div className="edpin">
              <button type="button" className={'btn sm' + (spot ? '' : ' pri')} onClick={() => setPicking(true)} disabled={busy}>
                {spot ? '📍 Move the pin' : '📍 Place on map'}
              </button>
              {spot ? (
                <button type="button" className="linkbtn" onClick={() => setSpot(null)}>
                  Remove from the map
                </button>
              ) : null}
              {moved ? <span className="mute small">{spot ? 'New spot, saved when you tap Save.' : 'Removed when you tap Save.'}</span> : null}
            </div>
          </div>
        ) : null}

        <div className="edf">
          <span>Picture</span>
          <div className="edpic">
            {f.image ? <img src={mediaUrl(f.image)} alt="" /> : <div className="edpic-0">No picture</div>}
            <div className="edpic-b">
              <button type="button" className="btn sm" onClick={() => fileRef.current?.click()} disabled={busy}>
                {f.image ? 'Change picture' : 'Add a picture'}
              </button>
              {f.image ? (
                <button type="button" className="linkbtn" onClick={() => set({ image: null })}>
                  Remove
                </button>
              ) : null}
            </div>
          </div>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => pickPhoto(e.target.files)} />
        </div>

        <div className="edf">
          <span>More info (optional)</span>
          {f.details.map((d, i) => (
            <div className="eddet" key={i}>
              <input type="text" value={d.k} onChange={(e) => setDetail(i, { k: e.target.value })} placeholder="Label, e.g. Style" maxLength={40} list="ed-ideas" aria-label="Detail label" />
              <input type="text" value={d.v} onChange={(e) => setDetail(i, { v: e.target.value })} placeholder="Value, e.g. Art deco" maxLength={200} aria-label="Detail value" />
              <button type="button" className="x" onClick={() => set({ details: f.details.filter((_, j) => j !== i) })} aria-label="Remove this detail">
                ×
              </button>
            </div>
          ))}
          <datalist id="ed-ideas">
            {DETAIL_IDEAS.filter((k) => !f.details.some((d) => d.k.toLowerCase() === k.toLowerCase())).map((k) => (
              <option key={k} value={k} />
            ))}
          </datalist>
          {f.details.length < 16 ? (
            <button type="button" className="linkbtn" style={{ justifySelf: 'start', paddingLeft: 0 }} onClick={() => set({ details: [...f.details, { k: '', v: '' }] })}>
              + Add info (style, era, price…)
            </button>
          ) : null}
        </div>

        <label className="unvtog">
          <input type="checkbox" checked={!!f.unverified} onChange={(e) => set({ unverified: e.target.checked })} /> Not confirmed yet
        </label>

        <div className="edfoot">
          <button type="button" className="btn danger-t" onClick={remove} disabled={busy}>
            Delete
          </button>
          <span />
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn pri" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
      {picking && map ? (
        <PlacePin
          map={map}
          name={f.name.trim() || entry.name}
          start={spot}
          pins={pins.filter((p) => p.id !== entry.key)}
          onClose={() => setPicking(false)}
          onPick={(s) => {
            setSpot(s);
            setPicking(false);
          }}
        />
      ) : null}
    </div>
  );
}
