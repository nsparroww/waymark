'use client';
// A reader who is not signed in keeps guide ticks and collected items in this browser.
// These read them back on the game page: a "Continue" button and the progress card.
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { localCollected } from '@/lib/localComp';
import type { Link as StepLink } from '@/lib/compendium';
import type { EntryInfo } from '@/lib/types';

export type LocalGuide = { id: string; title: string; checks: string[]; text: Record<string, string> };
type Cont = { id: string; title: string; done: number; total: number; next: string };

function read(k: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(k) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function useLocal(guides: LocalGuide[]) {
  const [cont, setCont] = useState<Cont[] | null>(null);
  useEffect(() => {
    const out: Cont[] = [];
    for (const g of guides) {
      const done = new Set(read('wm:p:' + g.id));
      const n = g.checks.filter((c) => done.has(c)).length;
      const next = g.checks.find((c) => !done.has(c));
      if (n && next) out.push({ id: g.id, title: g.title, done: n, total: g.checks.length, next: g.text[next] || 'next step' });
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage, read after hydration
    setCont(out);
  }, [guides]);
  return cont;
}

/** The hero's "Continue" button, once this browser has ticks in one of the game's guides. */
export function LocalContinueButton({ guides }: { guides: LocalGuide[] }) {
  const cont = useLocal(guides);
  const c = cont?.[0];
  if (!c) return null;
  return (
    <Link className="btn pri lcont" href={`/guides/${c.id}#next`}>
      Continue the walkthrough · {c.done}/{c.total}
    </Link>
  );
}

/** The "Your progress" card for a reader who is not signed in. */
export function LocalProgressCard({ gameId, guides, entries, linked }: { gameId: string; guides: LocalGuide[]; entries: Record<string, EntryInfo>; linked: Record<string, StepLink[]> }) {
  const cont = useLocal(guides);
  const [got, setGot] = useState(0);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage, read after hydration
    setGot(localCollected(gameId, { entries, linked }).size);
  }, [gameId, entries, linked]);
  const total = Object.keys(entries).length;
  const pct = total ? Math.round((got / total) * 100) : 0;
  return (
    <>
      {total ? (
        <div className="prog">
          <div className="bar">
            <b style={{ width: `${pct}%` }} />
          </div>
          <span>
            {got} of {total} collected · {pct}%
          </span>
        </div>
      ) : null}
      {cont?.length ? (
        <ul className="hub-cont">
          {cont.map((c) => (
            <li key={c.id}>
              <Link href={`/guides/${c.id}#next`}>
                <b>Continue: {c.next}</b>
                <span className="mute small">
                  {c.title} · {c.done} of {c.total} steps
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mute small">Tick steps in a guide and you can pick up right where you stopped from here.</p>
      )}
      <p className="mute small">
        Saved in this browser. <Link href={`/login?next=/games/${gameId}`}>Sign in</Link> to keep it on every device.
      </p>
    </>
  );
}
