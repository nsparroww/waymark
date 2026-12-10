'use client';
// At 25%, 50%, 75% and 100% of a guide: a small "share your progress" card, once per milestone.
// The link previews as a progress card on Discord, Reddit, X and in messages (/guides/<id>/card).
import { useEffect, useRef, useState } from 'react';
import ShareButton from '@/components/ShareButton';

const STEPS = [25, 50, 75, 100];

export default function ProgressMilestone({ guideId, path, title, pct, trophies = 0 }: { guideId: string; path: string; title: string; pct: number; trophies?: number }) {
  const [shown, setShown] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const prev = useRef(pct);
  // saved progress loads just after the page opens; only ticks made after that count
  const armed = useRef(false);
  useEffect(() => {
    const t = setTimeout(() => (armed.current = true), 2500);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const was = prev.current;
    prev.current = pct;
    if (!armed.current || pct <= was) return;
    const m = [...STEPS].reverse().find((s) => was < s && pct >= s);
    if (!m) return;
    const key = `hr:milestone:${guideId}:${m}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, '1');
    } catch {}
    setShown(m);
  }, [pct, guideId]);

  if (shown == null) return null;
  const q = `p=${shown}${trophies ? `&t=${trophies}` : ''}`;
  const link = `${path}?${q}`;
  const text = shown >= 100 ? `I finished ${title} 100%` : `I’m ${shown}% through ${title}`;

  async function copy() {
    const url = location.origin + link;
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      prompt('Copy this:', `${text} ${url}`);
    }
  }

  return (
    <div className="milestone" role="status">
      <button type="button" className="x" aria-label="Close" onClick={() => setShown(null)}>
        ×
      </button>
      <b>{shown >= 100 ? '🏆 100% done!' : `🎉 ${shown}% through!`}</b>
      <span className="mute small">Share your progress card. It shows up as a picture on Discord, Reddit and X.</span>
      {/* eslint-disable-next-line @next/next/no-img-element -- the generated share card */}
      <img src={`/guides/${guideId}/card?${q}`} width={1200} height={630} alt={text} loading="lazy" />
      <span className="milestone-b">
        <ShareButton className="btn sm pri" label="Share" title={text} path={link} />
        <button type="button" className="btn sm" onClick={copy}>
          {copied ? '✓ Copied' : 'Copy for Discord'}
        </button>
      </span>
    </div>
  );
}
