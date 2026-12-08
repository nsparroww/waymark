'use client';
// "Share": the phone's own share sheet where there is one, otherwise Reddit, X and copy link.
import { useEffect, useRef, useState } from 'react';

export default function ShareButton({ title, path, className = 'btn', label = 'Share' }: { title: string; path?: string; className?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [up, setUp] = useState(false); // open above the button when it sits low on the screen (bottom bars)
  const box = useRef<HTMLSpanElement>(null);
  const link = () => {
    const u = new URL(path || location.pathname, location.origin);
    if (!path) u.search = '';
    return u.toString();
  };

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);

  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ title, url: link() });
      } catch {
        /* closed the share sheet */
      }
      return;
    }
    const r = box.current?.getBoundingClientRect();
    setUp(!!r && r.bottom > innerHeight - 260);
    setOpen((o) => !o);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link());
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      prompt('Copy this link:', link());
    }
  }

  const u = open ? encodeURIComponent(link()) : '';
  const t = encodeURIComponent(title);
  return (
    <span className="sharebox" ref={box}>
      <button type="button" className={className} onClick={share} aria-expanded={open}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 002 2h10a2 2 0 002-2v-6" />
        </svg>{' '}
        {label}
      </button>
      {open ? (
        <span className={up ? 'sharepop up' : 'sharepop'} role="menu">
          <a role="menuitem" href={`https://www.reddit.com/submit?url=${u}&title=${t}`} target="_blank" rel="noopener noreferrer">
            Reddit
          </a>
          <a role="menuitem" href={`https://x.com/intent/post?url=${u}&text=${t}`} target="_blank" rel="noopener noreferrer">
            X
          </a>
          <button role="menuitem" type="button" onClick={copy}>
            {copied ? '✓ Copied' : 'Copy link'}
          </button>
        </span>
      ) : null}
    </span>
  );
}
