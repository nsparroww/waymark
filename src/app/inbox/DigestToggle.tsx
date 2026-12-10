'use client';
// In the inbox: turn the weekly "new from writers you follow" email on or off.
import { useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';

export default function DigestToggle({ userId, initial, following }: { userId: string; initial: boolean; following: number }) {
  const [on, setOn] = useState(initial);
  const [msg, setMsg] = useState('');
  async function flip(next: boolean) {
    setOn(next);
    setMsg('');
    const { error } = await supabaseBrowser().from('profiles').update({ digest_email: next }).eq('id', userId);
    if (error) {
      setOn(!next);
      return setMsg(/digest_email|schema cache/.test(error.message) ? 'The site database needs its latest update (weekly email migration) first.' : error.message);
    }
    setMsg(next ? 'On. You’ll get an email on Mondays when writers you follow have added something.' : 'Off.');
  }
  return (
    <div className="digest">
      <label>
        <input type="checkbox" checked={on} onChange={(e) => flip(e.target.checked)} /> <b>Weekly email</b>
        <span className="mute small"> · what the {following ? `${following} ` : ''}writer{following === 1 ? '' : 's'} you follow added, once a week, only when there’s something new</span>
      </label>
      {msg ? (
        <p className="small" role="status">
          {msg}
        </p>
      ) : null}
    </div>
  );
}
