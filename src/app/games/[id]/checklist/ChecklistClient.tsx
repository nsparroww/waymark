'use client';
// "All 53 guns": one category or sub-category as a checklist with ticks, numbers and map links.
import { useState } from 'react';
import Link from 'next/link';
import EmbedButton from '@/components/EmbedButton';
import { supabaseBrowser } from '@/lib/supabase/client';
import { toggleEntry, type CompData } from '@/lib/compendium';
import type { EntryInfo } from '@/lib/types';

export default function ChecklistClient({
  game,
  section,
  sub,
  total,
  items,
  data,
  collected: initial,
  signedIn,
  hasMap,
}: {
  game: { id: string; name: string };
  section: { id: string; name: string; color: string };
  sub: string;
  total: number | null;
  items: EntryInfo[];
  data: Pick<CompData, 'entries' | 'linked'>;
  collected: string[];
  signedIn: boolean;
  hasMap: boolean;
}) {
  const [got, setGot] = useState(() => new Set(initial));
  const [missing, setMissing] = useState(false);
  const [err, setErr] = useState('');
  const what = sub || section.name;
  const n = items.filter((e) => got.has(e.key)).length;
  const shown = missing ? items.filter((e) => !got.has(e.key)) : items;
  const here = `/games/${game.id}/checklist?section=${section.id}${sub ? `&sub=${encodeURIComponent(sub)}` : ''}`;

  async function tick(key: string) {
    const on = !got.has(key);
    setGot((s) => {
      const x = new Set(s);
      if (on) x.add(key);
      else x.delete(key);
      return x;
    });
    try {
      await toggleEntry(supabaseBrowser(), data, key, on);
    } catch (e) {
      setErr((e as Error).message);
      setGot((s) => {
        const x = new Set(s);
        if (on) x.delete(key);
        else x.add(key);
        return x;
      });
    }
  }

  return (
    <div className="wrap cklist" style={{ paddingBlock: 20, ['--c' as string]: section.color }}>
      <div className="crumb noprint">
        <Link href={`/games/${game.id}`}>{game.name}</Link> / <Link href={`/games/${game.id}/checklist`}>Checklists</Link>
      </div>
      <h1 style={{ margin: '6px 0 2px' }}>
        All {total ? `${total} ` : ''}
        {what}
      </h1>
      <p className="mute" style={{ margin: 0 }}>
        {game.name} · {sub ? `${section.name} · ` : ''}
        {signedIn ? `${n} of ${total || items.length} collected` : `${items.length} listed`}
        {total && items.length < total ? ` · ${total - items.length} not in the compendium yet` : ''}
      </p>
      {signedIn ? (
        <div className="prog" style={{ margin: '10px 0 0' }}>
          <div className="bar">
            <b style={{ width: `${Math.round((n / Math.max(1, total || items.length)) * 100)}%` }} />
          </div>
        </div>
      ) : null}
      <div className="cktools noprint">
        {signedIn ? (
          <button type="button" className="btn sm" aria-pressed={missing} onClick={() => setMissing(!missing)}>
            {missing ? 'Show all' : 'Missing only'}
          </button>
        ) : (
          <Link className="btn sm" href={`/login?next=${encodeURIComponent(here)}`}>
            Sign in to tick
          </Link>
        )}
        <button type="button" className="btn sm" onClick={() => print()}>
          ⎙ Print / PDF
        </button>
        <EmbedButton className="btn sm" path={`/embed/checklist/${game.id}?section=${section.id}${sub ? `&sub=${encodeURIComponent(sub)}` : ''}`} height={520} what={`${game.name}: all ${what}`} />
        {hasMap ? (
          <Link className="btn sm" href={`/games/${game.id}/map?section=${section.id}`}>
            📍 Map
          </Link>
        ) : null}
        <Link className="btn sm" href={`/games/${game.id}/compendium?section=${section.id}`}>
          Compendium
        </Link>
      </div>
      {err ? (
        <p className="err danger" role="alert">
          {err}
        </p>
      ) : null}
      {shown.length ? (
        <ol className="ck">
          {shown.map((e) => {
            const on = got.has(e.key);
            return (
              <li key={e.key} className={on ? 'got' : ''}>
                <label className="ck-t">
                  <input type="checkbox" checked={on} disabled={!signedIn} onChange={() => tick(e.key)} aria-label={`Collected ${e.name}`} />
                </label>
                <span className="ck-n">{e.nth ? `#${e.nth}` : ''}</span>
                <span className="ck-b">
                  <Link href={`/games/${game.id}/compendium/${e.key}`} className="ck-name">
                    {e.name}
                  </Link>
                  {e.unverified ? <span className="unv">Unverified</span> : null}
                  {e.location ? <small>{e.location}</small> : null}
                </span>
                {hasMap && e.x != null ? (
                  <Link className="ck-map noprint" href={`/games/${game.id}/map?section=${section.id}&pin=${e.key}`} aria-label={`${e.name} on the map`} title="Show on the map">
                    📍
                  </Link>
                ) : null}
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="empty">{missing ? `You have every ${what} listed here.` : `Nothing in ${what} yet.`}</div>
      )}
    </div>
  );
}
