'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';

/** Marks every followed author's updates as seen. */
export default function FollowSeen() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="btn sm"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await supabaseBrowser().from('follows').update({ seen_at: new Date().toISOString() }).neq('author_id', '00000000-0000-0000-0000-000000000000');
        router.refresh();
      }}
    >
      Mark all as seen
    </button>
  );
}
