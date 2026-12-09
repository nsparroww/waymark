'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { deleteGuide } from '@/app/play/actions';

/** The author's Delete guide button, the same delete as in Play mode and the editor, for every guide type. */
export default function DeleteGuideButton({ id, title, gameId, published, className = 'btn sm danger-t' }: { id: string; title: string; gameId: string; published: boolean; className?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function remove() {
    const what = published ? 'This guide is published: readers will lose it, with their ticks and comments.' : 'Only you can see this draft.';
    if (!confirm(`Delete “${title || 'this guide'}” for good?\n\n${what}\nCompendium entries you added stay in the compendium. This cannot be undone.`)) return;
    setErr('');
    setBusy(true);
    const res = await deleteGuide(id);
    if (res.error) {
      setBusy(false);
      setErr(res.error);
      return;
    }
    router.replace(`/games/${res.gameId || gameId}`);
    router.refresh();
  }
  return (
    <>
      <button type="button" className={className} onClick={remove} disabled={busy}>
        {busy ? 'Deleting…' : '🗑 Delete guide'}
      </button>
      {err ? (
        <span className="danger small" role="alert">
          {err}
        </span>
      ) : null}
    </>
  );
}
