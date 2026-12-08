'use client';
// The author tells followers what changed in a guide ("Added Mission 12"). Shows in their inbox.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';
import { guideNoted } from '@/lib/ping-actions';

export default function PostUpdate({ guideId, steps, lastTotal, followers }: { guideId: string; steps: number; lastTotal: number | null; followers: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sent, setSent] = useState(false);
  const added = lastTotal == null ? null : steps - lastTotal;

  async function post() {
    setBusy(true);
    setErr('');
    const { error } = await supabaseBrowser().from('guide_updates').insert({ guide_id: guideId, note: note.trim().slice(0, 280), step_total: steps });
    setBusy(false);
    if (error) return setErr(/guide_updates|schema cache/.test(error.message) ? 'The site database needs its latest update (migration 1500) first.' : error.message);
    guideNoted(guideId).catch(() => {});
    setOpen(false);
    setNote('');
    setSent(true);
    router.refresh();
  }

  return (
    <>
      <button type="button" className="btn sm" onClick={() => setOpen(true)}>
        {sent ? '✓ Followers told' : '📣 Tell followers what’s new'}
      </button>
      {open ? (
        <div className="edmodal" role="dialog" aria-modal="true" aria-label="Tell followers what's new" onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div className="edbox">
            <div className="sheet-h">
              <b>What’s new in your guide?</b>
              <button type="button" className="x" onClick={() => setOpen(false)} aria-label="Close">
                ×
              </button>
            </div>
            <p className="small mute" style={{ marginTop: 0 }}>
              {followers ? `Your ${followers} follower${followers === 1 ? ' sees' : 's see'} this in their inbox.` : 'People who follow you see this in their inbox.'} Readers see it at the top of the guide too.
              {added != null && added > 0 ? ` You added ${added} step${added === 1 ? '' : 's'} since your last note.` : ''}
            </p>
            <textarea className="tpaste" rows={3} maxLength={280} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Added Mission 12 and 10 more collectibles" autoFocus />
            <p className="small mute" style={{ margin: '4px 0 10px', textAlign: 'right' }}>
              {note.length}/280
            </p>
            {err ? <p className="err danger">{err}</p> : null}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="btn" onClick={() => setOpen(false)}>
                Cancel
              </button>
              <button type="button" className="btn pri" disabled={busy || !note.trim()} onClick={post}>
                {busy ? 'Posting…' : 'Post'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
