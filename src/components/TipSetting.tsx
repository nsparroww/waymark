'use client';
// On the author's own page: the link readers use to support them.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';
import { cleanTip, tipSite } from '@/lib/tips';

export default function TipSetting({ userId, initial }: { userId: string; initial: string | null }) {
  const router = useRouter();
  const [v, setV] = useState(initial || '');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const url = cleanTip(v);
    if (v.trim() && !url) return setMsg('Use a Ko-fi, PayPal.me, Buy Me a Coffee, Patreon, Streamlabs or Throne link, like ko-fi.com/yourname');
    setBusy(true);
    const { error } = await supabaseBrowser().from('profiles').update({ tip_url: url }).eq('id', userId);
    setBusy(false);
    if (error) return setMsg(/tip_url|schema cache/.test(error.message) ? 'The site database needs its latest update (migration 1500) first.' : error.message);
    setV(url || '');
    setMsg(url ? `Saved. A “Support” button to your ${tipSite(url)} now shows at the end of your guides.` : 'Removed.');
    router.refresh();
  }

  return (
    <form className="tipset" onSubmit={save}>
      <h2>☕ Tip jar</h2>
      <p className="mute small">Readers who found your guide useful can send you a tip. Paste your Ko-fi, PayPal.me, Buy Me a Coffee, Patreon, Streamlabs or Throne link. HundroRun takes nothing.</p>
      <div className="tipset-r">
        <input value={v} onChange={(e) => setV(e.target.value)} placeholder="ko-fi.com/yourname" aria-label="Tip link" inputMode="url" autoCapitalize="none" autoCorrect="off" />
        <button className="btn pri" type="submit" disabled={busy}>
          Save
        </button>
      </div>
      {msg ? <p className="small" role="status">{msg}</p> : null}
    </form>
  );
}
