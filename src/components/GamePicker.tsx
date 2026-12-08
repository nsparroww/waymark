'use client';
/* eslint-disable @next/next/no-img-element -- small cover thumbnails from the games table */
// Choosing the game for a guide: search by name or short name (gta 6, rdr2, botw), popular games first.
import { useEffect, useMemo, useRef, useState } from 'react';
import { mediaUrl } from '@/lib/media';

export type PickGame = { id: string; name: string; cover_url?: string | null; guides?: number };

const ROMAN: Record<string, string> = { i: '1', ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10', xi: '11', xii: '12', xiii: '13', xiv: '14', xv: '15', xvi: '16' };
const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

/** Every way someone might type the game: full words, roman numerals as digits, initials ("gta6", "botw"). */
function keys(name: string) {
  const w = norm(name);
  const d = w.map((x) => ROMAN[x] || x);
  const small = new Set(['of', 'the', 'and', 'a', 'to', 'in']);
  const ini = (arr: string[]) => arr.map((x) => (/^\d+$/.test(x) ? x : x[0])).join('');
  return { words: [...new Set([...w, ...d])], flat: d.join(''), initials: [ini(d), ini(d.filter((x) => !small.has(x)))] };
}

function score(q: string[], k: ReturnType<typeof keys>) {
  if (!q.length) return 0;
  const qs = q.join('');
  let s = 0;
  if (k.flat.startsWith(qs)) s += 6;
  if (k.initials.some((i) => i === qs)) return s + 10; // "gta 6", "rdr2", "botw"
  if (qs.length > 1 && k.initials.some((i) => i.startsWith(qs))) return s + 5;
  for (const t of q) {
    if (k.words.some((w) => w === t)) s += 3;
    else if (k.words.some((w) => w.startsWith(t))) s += 2;
    else if (k.flat.includes(t)) s += 1;
    else return 0; // every typed word has to match something
  }
  return s;
}

export default function GamePicker({ games, onPick, onNew, onClose }: { games: PickGame[]; onPick: (id: string) => void; onNew: (name: string) => void; onClose?: () => void }) {
  const [q, setQ] = useState('');
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => box.current?.focus(), []);
  const index = useMemo(() => games.map((g) => ({ g, k: keys(g.name) })), [games]);
  const popular = useMemo(() => games.filter((g) => g.guides).sort((a, b) => (b.guides || 0) - (a.guides || 0)).slice(0, 8), [games]);
  const qn = norm(q);
  const found = useMemo(
    () =>
      qn.length
        ? index
            .map((x) => ({ g: x.g, s: score(qn, x.k) }))
            .filter((x) => x.s)
            .sort((a, b) => b.s - a.s || (b.g.guides || 0) - (a.g.guides || 0) || a.g.name.localeCompare(b.g.name))
            .slice(0, 40)
            .map((x) => x.g)
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- qn is derived from q
    [q, index],
  );

  const row = (g: PickGame) => (
    <button key={g.id} type="button" className="gprow" onClick={() => onPick(g.id)}>
      {g.cover_url ? <img src={mediaUrl(g.cover_url)} alt="" loading="lazy" /> : <span className="gpnoart">{g.name.slice(0, 1)}</span>}
      <span className="gpname">{g.name}</span>
      {g.guides ? <span className="gpn">{g.guides} guide{g.guides === 1 ? '' : 's'}</span> : null}
    </button>
  );

  return (
    <div className="edmodal" role="dialog" aria-modal="true" aria-label="Choose the game" onClick={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="edbox gpbox">
        <div className="sheet-h">
          <b style={{ fontSize: 19 }}>Which game is your guide for?</b>
          {onClose ? (
            <button type="button" className="x" aria-label="Close" onClick={onClose}>
              ×
            </button>
          ) : null}
        </div>
        <input ref={box} type="search" className="gpsearch" placeholder={`Search ${games.length.toLocaleString()} games (try “gta 6”)`} value={q} onChange={(e) => setQ(e.target.value)} enterKeyHint="search" />
        <div className="gplist">
          {qn.length ? (
            found.length ? (
              found.map(row)
            ) : (
              <p className="mute" style={{ margin: '6px 2px' }}>
                No game matches “{q.trim()}”.
              </p>
            )
          ) : (
            <>
              {popular.length ? <div className="gphead">Popular on HundroRun</div> : null}
              {popular.map(row)}
              <p className="mute" style={{ margin: '10px 2px 0', fontSize: 14.5 }}>
                Type a name or short name to find any game.
              </p>
            </>
          )}
        </div>
        {qn.length ? (
          <button type="button" className="btn gpnew" onClick={() => onNew(q.trim())}>
            Not listed? Add “{q.trim()}” as a new game
          </button>
        ) : null}
      </div>
    </div>
  );
}
