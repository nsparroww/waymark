'use client';
/* eslint-disable @next/next/no-img-element -- screenshots are user uploads served straight from Supabase storage */
// Screenshot inbox: upload a batch of screenshots (e.g. 20 from the console), then attach each one
// to a guide step or a compendium entry when there is time. Inbox rows are private (migration 0800).
import { useRef, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { uniqueId, uploadImage } from '@/lib/upload';
import { mediaUrl } from '@/lib/media';
import type { Block } from '@/lib/blocks';
import { placeImage, type NewEntry, type PlayResult } from '../actions';

export type Shot = { id: string; path: string; created_at: string };

const NEEDS_DB = 'The site database needs its latest update (migration 0800) for the screenshot inbox.';

export async function loadShots(gameId: string): Promise<Shot[] | null> {
  const { data, error } = await supabaseBrowser().from('screenshots').select('id,path,created_at').eq('game_id', gameId).order('created_at').limit(500);
  return error ? null : (data as Shot[]);
}

const KIND: Record<string, string> = { mission: 'Mission', step: 'Step', warn: 'Missable', tip: 'Tip', photo: 'Photo', text: 'Text' };
const plain = (raw: string) =>
  raw
    .replace(/^#{1,3}\s+|^[-*] \[[ x]\]\s+(\?\s+)?|^:::\w*|^:::$|^>\s*/gim, '')
    .replace(/@(entry|pin)\([\w-]+\)|!\[[^\]]*\]\(img:[\w-]+\)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 70);

export default function ShotInbox({
  userId,
  gameId,
  guideId,
  body,
  blocks,
  entries,
  shots,
  setShots,
  onApplied,
  onEntryImage,
  onAddNow,
  onClose,
}: {
  userId: string;
  gameId: string;
  guideId: string;
  body: string;
  blocks: Block[];
  entries: NewEntry[];
  /** null: the inbox table does not exist yet */
  shots: Shot[] | null;
  setShots: (s: Shot[]) => void;
  onApplied: (res: PlayResult, msg: string) => void;
  onEntryImage: (entryId: string, path: string) => void;
  onAddNow: () => void;
  onClose: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [prog, setProg] = useState<{ done: number; total: number } | null>(null);
  const [sel, setSel] = useState<Shot | null>(null);
  const [after, setAfter] = useState<string>('end');
  const [entry, setEntry] = useState('');
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const list = shots || [];

  async function upload(files: FileList | null) {
    const fs = [...(files || [])].filter((f) => !f.type || f.type.startsWith('image/'));
    if (fileRef.current) fileRef.current.value = '';
    if (!fs.length) return;
    if (shots === null) return setErr(NEEDS_DB);
    setErr('');
    setProg({ done: 0, total: fs.length });
    let next = [...list];
    const failed: string[] = [];
    for (const [i, f] of fs.entries()) {
      try {
        const { path, w, h } = await uploadImage(userId, f, 1600);
        const { data, error } = await supabaseBrowser().from('screenshots').insert({ game_id: gameId, path, width: w, height: h }).select('id,path,created_at').single();
        if (error) throw new Error(error.message);
        next = [...next, data as Shot];
        setShots(next);
      } catch (e) {
        failed.push(`${f.name || 'image ' + (i + 1)}: ${(e as Error).message}`);
      }
      setProg({ done: i + 1, total: fs.length });
    }
    setProg(null);
    if (failed.length) setErr(`${failed.length} could not be uploaded. ${failed[0]}`);
  }

  function pick(s: Shot) {
    setSel(sel?.id === s.id ? null : s);
    setCaption('');
    setErr('');
    // default: after the last step, where you are in the game
    const lastStep = [...blocks].reverse().findIndex((b) => b.kind === 'step');
    setAfter(lastStep < 0 ? 'end' : String(blocks.length - 1 - lastStep));
  }

  const done = (s: Shot) => {
    setShots(list.filter((x) => x.id !== s.id));
    setSel(null);
    // the file stays in storage: the guide or the entry now uses it
    void supabaseBrowser().from('screenshots').delete().eq('id', s.id);
  };

  async function toGuide() {
    if (!sel) return;
    setBusy(true);
    setErr('');
    const b = after === 'end' ? null : blocks[Number(after)];
    const res = await placeImage(guideId, body, 'i' + uniqueId(), sel.path, caption, b ? b.end : null);
    setBusy(false);
    if (res.error) {
      onApplied(res, '');
      return setErr(res.error);
    }
    onApplied(res, b ? 'Screenshot added after that ' + KIND[b.kind].toLowerCase() : 'Screenshot added at the end');
    done(sel);
  }

  async function toEntry() {
    const e = entries.find((x) => x.id === entry);
    if (!sel || !e) return;
    if (e.image && !confirm(`Replace the picture of “${e.name}”?`)) return;
    setBusy(true);
    setErr('');
    const { data, error } = await supabaseBrowser().from('compendium_entries').update({ image: sel.path }).eq('id', e.id).select('id').maybeSingle();
    setBusy(false);
    if (error) return setErr(error.message);
    if (!data) return setErr('Only the person who added that entry can change its picture.');
    onEntryImage(e.id, sel.path);
    onApplied({}, `Picture set for ${e.name}`);
    done(sel);
  }

  async function remove(s: Shot) {
    if (!confirm('Delete this screenshot?')) return;
    const sb = supabaseBrowser();
    const { error } = await sb.from('screenshots').delete().eq('id', s.id);
    if (error) return setErr(error.message);
    await sb.storage.from('guide-media').remove([s.path]);
    setShots(list.filter((x) => x.id !== s.id));
    setSel(null);
  }

  return (
    <div className="edmodal" role="dialog" aria-modal="true" aria-label="Photos and screenshot inbox" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="edbox shots">
        <div className="sheet-h">
          <b>Photos &amp; screenshots</b>
          <button type="button" className="x" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <div className="shots-add">
          <button type="button" className="btn" onClick={onAddNow}>
            ▣ Add to guide now
          </button>
          <button type="button" className="btn pri" onClick={() => fileRef.current?.click()} disabled={!!prog}>
            ⧉ Upload to inbox
          </button>
        </div>
        <p className="mute small" style={{ margin: 0 }}>
          The inbox holds screenshots until you attach them: upload a whole batch from your console or phone, then put each one after a step or on a compendium entry.
        </p>
        {prog ? (
          <div className="tileprog" role="status">
            <b>Uploading…</b> {prog.done} of {prog.total}
            <div className="bar">
              <b style={{ width: `${Math.round((prog.done / prog.total) * 100)}%` }} />
            </div>
          </div>
        ) : null}
        {err ? (
          <p className="err danger" role="alert">
            {err}
          </p>
        ) : null}
        {shots === null ? (
          <p className="mute">{NEEDS_DB}</p>
        ) : list.length ? (
          <>
            <b className="small">Inbox · {list.length}</b>
            <div className="shotgrid">
              {list.map((s) => (
                <button key={s.id} type="button" className={'shot' + (sel?.id === s.id ? ' on' : '')} onClick={() => pick(s)} aria-pressed={sel?.id === s.id}>
                  <img src={mediaUrl(s.path)} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          </>
        ) : (
          <p className="mute">The inbox is empty.</p>
        )}

        {sel ? (
          <div className="shotact">
            <img src={mediaUrl(sel.path)} alt="" />
            <input type="text" value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Caption (optional)" maxLength={140} aria-label="Caption" />
            <label className="edf">
              <span>Put it in the guide after</span>
              <select value={after} onChange={(e) => setAfter(e.target.value)}>
                <option value="end">The end of the guide</option>
                {blocks.map((b, i) =>
                  b.kind === 'photo' ? null : (
                    <option key={i} value={i}>
                      {KIND[b.kind]}: {plain(b.raw) || '…'}
                    </option>
                  ),
                )}
              </select>
            </label>
            <button type="button" className="btn pri" onClick={toGuide} disabled={busy}>
              Add to the guide
            </button>
            {entries.length ? (
              <>
                <label className="edf">
                  <span>Or use it as the picture of</span>
                  <select value={entry} onChange={(e) => setEntry(e.target.value)}>
                    <option value="">Pick a compendium entry…</option>
                    {entries.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.name}
                        {e.image ? ' (has a picture)' : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="button" className="btn" onClick={toEntry} disabled={busy || !entry}>
                  Set as its picture
                </button>
              </>
            ) : null}
            <button type="button" className="linkbtn danger-t" style={{ justifySelf: 'start', paddingLeft: 0 }} onClick={() => remove(sel)}>
              Delete this screenshot
            </button>
          </div>
        ) : null}
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => upload(e.target.files)} />
      </div>
    </div>
  );
}
