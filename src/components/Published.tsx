'use client';
// The moment a writer publishes: a small celebration with the link to share and what to do next.
// Shown once, when the editor sends the writer here with ?published=1.
import Link from 'next/link';
import { useEffect, useState } from 'react';
import ShareButton from './ShareButton';

export default function Published({ title, path, author, steps, sections }: { title: string; path: string; author: string; steps: number; sections: number }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const u = new URL(location.href);
    if (u.searchParams.get('published') !== '1') return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the address after hydration
    setOpen(true);
    u.searchParams.delete('published');
    history.replaceState(null, '', u.pathname + u.search + u.hash);
  }, []);
  if (!open) return null;
  const link = typeof location === 'undefined' ? path : new URL(path, location.origin).toString();
  return (
    <div className="edmodal" role="dialog" aria-modal="true" aria-labelledby="pub-h" onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div className="edbox pubbox">
        <div className="pub-burst" aria-hidden="true">
          🎉
        </div>
        <b id="pub-h" className="pub-h">
          Your guide is live
        </b>
        <p className="mute" style={{ margin: 0 }}>
          <b style={{ color: 'var(--ink)' }}>{title}</b> is now on HundroRun
          {sections || steps ? ` with ${[sections ? `${sections} part${sections === 1 ? '' : 's'}` : '', steps ? `${steps} step${steps === 1 ? '' : 's'}` : ''].filter(Boolean).join(' and ')}` : ''}. Players can read it, tick it off and follow you for updates.
        </p>
        <div className="pub-link">
          <input type="text" readOnly value={link} aria-label="Link to your guide" onFocus={(e) => e.currentTarget.select()} />
          <button
            type="button"
            className="btn pri"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link);
                setCopied(true);
              } catch {}
            }}
          >
            {copied ? 'Copied' : 'Copy link'}
          </button>
        </div>
        <div className="pub-acts">
          <ShareButton className="btn" title={title} path={path} label="Share it" />
          <Link className="btn" href={`/u/${encodeURIComponent(author)}`} onClick={() => setOpen(false)}>
            See your profile
          </Link>
          <button type="button" className="btn" onClick={() => setOpen(false)}>
            Read it like a player
          </button>
        </div>
        <p className="mute small" style={{ margin: 0 }}>
          Tip: guides grow. Each time you add to it, post a short “What’s new” note from the bar above your guide and your followers hear about it.
        </p>
      </div>
    </div>
  );
}
