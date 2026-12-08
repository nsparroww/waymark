'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';

export default function LoginForm({ next }: { next: string }) {
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const email = String(f.get('email') || '').trim(),
      password = String(f.get('password') || ''),
      username = String(f.get('username') || '').trim();
    setErr('');
    setMsg('');
    if (mode === 'up' && !/^[A-Za-z0-9_]{3,24}$/.test(username)) return setErr('Usernames are 3 to 24 letters, numbers or underscores.');
    setBusy(true);
    const sb = supabaseBrowser();
    const res =
      mode === 'in'
        ? await sb.auth.signInWithPassword({ email, password })
        : await sb.auth.signUp({ email, password, options: { data: { username }, emailRedirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(next)}` } });
    setBusy(false);
    if (res.error) return setErr(res.error.message);
    if (mode === 'up' && !res.data.session) return setMsg('Check your email to confirm your account, then come back and sign in.');
    router.replace(next);
    router.refresh();
  }

  return (
    <div className="auth">
      <h1>{mode === 'in' ? 'Sign in' : 'Create an account'}</h1>
      <p className="mute" style={{ margin: 0 }}>
        An account keeps your checklist ticks, compendium and helpful votes on every device, and lets you publish guides.
      </p>
      <form onSubmit={submit}>
        {mode === 'up' ? (
          <div className="field">
            <label htmlFor="username">Username</label>
            <input type="text" id="username" name="username" autoComplete="username" required />
          </div>
        ) : null}
        <div className="field">
          <label htmlFor="email">Email</label>
          <input type="text" inputMode="email" id="email" name="email" autoComplete="email" required />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input type="password" id="password" name="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} minLength={8} required style={{ fontSize: 16, border: '1px solid var(--line)', borderRadius: 9, padding: '10px 12px', minHeight: 44, width: '100%', background: 'var(--bg)' }} />
        </div>
        {err ? <p className="err" role="alert">{err}</p> : null}
        {msg ? <p role="status">{msg}</p> : null}
        <button className="btn pri" type="submit" disabled={busy}>
          {busy ? 'Please wait…' : mode === 'in' ? 'Sign in' : 'Create account'}
        </button>
        <button className="btn" type="button" onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setErr(''); setMsg(''); }}>
          {mode === 'in' ? 'New here? Create an account' : 'Already have an account? Sign in'}
        </button>
      </form>
    </div>
  );
}
