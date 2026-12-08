'use client';
// "Embed": the <iframe> code for putting a guide card or a checklist on another site, with a live preview.
import { useState } from 'react';

export default function EmbedButton({ path, height, label = 'Embed', what, className = 'btn' }: { path: string; height: number; label?: string; what: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState<'auto' | 'light' | 'dark'>('auto');
  const [copied, setCopied] = useState(false);
  const src = () => {
    const u = new URL(path, location.origin);
    if (theme !== 'auto') u.searchParams.set('theme', theme);
    return u.toString();
  };
  const code = () => `<iframe src="${src()}" width="100%" height="${height}" style="border:0;max-width:720px" loading="lazy" title="${what.replace(/"/g, '&quot;')} on HundroRun"></iframe>`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(code());
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      prompt('Copy this code:', code());
    }
  }

  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M8 6 2 12l6 6M16 6l6 6-6 6" />
        </svg>{' '}
        {label}
      </button>
      {open ? (
        <div className="edmodal" role="dialog" aria-modal="true" aria-label="Embed" onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div className="edbox">
            <div className="sheet-h">
              <b style={{ fontSize: 18 }}>Embed on your site</b>
              <button type="button" className="x" aria-label="Close" onClick={() => setOpen(false)}>
                ×
              </button>
            </div>
            <p className="mute" style={{ margin: 0, fontSize: 14.5 }}>
              Paste this code into a blog, forum, wiki or Notion page. It always shows the latest version and links back here.
            </p>
            <div className="seg" role="group" aria-label="Colours">
              {(['auto', 'light', 'dark'] as const).map((t) => (
                <button key={t} type="button" aria-pressed={theme === t} onClick={() => setTheme(t)}>
                  {t === 'auto' ? 'Match their site' : t === 'light' ? 'Light' : 'Dark'}
                </button>
              ))}
            </div>
            <iframe key={theme} src={src()} title="Preview" style={{ width: '100%', height: Math.min(height, 420), border: 0, borderRadius: 14 }} />
            <textarea readOnly value={code()} rows={4} className="embedcode" onFocus={(e) => e.currentTarget.select()} />
            <button type="button" className="btn pri" onClick={copy}>
              {copied ? '✓ Copied' : 'Copy code'}
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
