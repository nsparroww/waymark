'use client';
import { useState } from 'react';

/** Starts Stripe Checkout or opens the billing portal, then leaves for Stripe. */
export default function MemberButton({ kind, label, className = 'btn pri' }: { kind: 'checkout' | 'portal'; label: string; className?: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function go() {
    setBusy(true);
    setErr('');
    try {
      const res = await fetch('/api/billing/' + kind, { method: 'POST' });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (data.url) return location.assign(data.url);
      setErr(data.error || 'Something went wrong. Try again in a minute.');
    } catch {
      setErr('Could not connect. Check your connection and try again.');
    }
    setBusy(false);
  }
  return (
    <div style={{ display: 'grid', gap: 8, justifyItems: 'start' }}>
      <button type="button" className={className} onClick={go} disabled={busy}>
        {busy ? 'Opening…' : label}
      </button>
      {err ? (
        <p className="err danger" role="alert" style={{ margin: 0 }}>
          {err}
        </p>
      ) : null}
    </div>
  );
}
