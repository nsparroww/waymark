'use client';
/* eslint-disable @next/next/no-img-element -- small cover thumbnails from the games table */
// Choosing the game for a guide: search by name or short name (gta 6, rdr2, botw), popular games first.
import { useEffect, useMemo, useRef, useState } from 'react';
import { mediaUrl } from '@/lib/media';

export type PickGame = { id: string; name: string; cover_url?: string | null; guides?: number };
/** a game found on Wikipedia that isn't on HundroRun yet */
export type WebGame = { name: string; year?: number; cover?: string };

/** Any video game, from Wikipedia: name, year and box art. Runs in the reader's browser. */
async function searchWeb(q: string, signal: AbortSignal): Promise<WebGame[]> {
  const u = new URL('https://en.wikipedia.org/w/api.php');
  Object.entries({ action: 'query', generator: 'search', gsrsearch: `${q} video game`, gsrnamespace: '0', gsrlimit: '12', prop: 'pageimages|description', piprop: 'thumbnail', pithumbsize: '320', format: 'json', origin: '*' }).forEach(([k, v]) => u.searchParams.set(k, v));
  const r = await fetch(u, { signal });
  if (!r.ok) return [];
  const j = (await r.json()) as { query?: { pages?: Record<string, { index: number; title: string; description?: string; thumbnail?: { source: string } }> } };
  return Object.values(j.query?.pages || {})
    .filter((p) => /video game/i.test(p.description || '') && !/series|franchise|character|company|developer|list of/i.test(p.description || ''))
    .sort((a, b) => a.index - b.index)
    .slice(0, 8)
    .map((p) => ({
      name: p.title.replace(/\s*\((\d{4} )?video game\)$/i, ''),
      year: Number((p.description || '').match(/\b(19[5-9]\d|20\d\d)\b/)?.[1]) || undefined,
      cover: p.thumbnail?.source && /^https:\/\/upload\.wikimedia\.org\//.test(p.thumbnail.source) ? p.thumbnail.source : undefined,
    }));
}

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

export default function GamePicker({ games, onPick, onNew, onClose }: { games: PickGame[]; onPick: (id: string) => void; onNew: (name: string, from?: WebGame) => void; onClose?: () => void }) {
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

  // games not on HundroRun yet: looked up on Wikipedia while the writer types
  const [web, setWeb] = useState<{ q: string; list: WebGame[] } | null>(null);
  const qt = q.trim();
  useEffect(() => {
    if (qt.length < 3) return;
    const ctl = new AbortController();
    const t = setTimeout(() => {
      searchWeb(qt, ctl.signal)
        .then((list) => setWeb({ q: qt, list }))
        .catch(() => {});
    }, 350);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [qt]);
  const known = useMemo(() => new Set(games.map((g) => norm(g.name).join(' '))), [games]);
  const webList = web && web.q === qt ? web.list.filter((w) => !known.has(norm(w.name).join(' '))) : [];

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
        <input ref={box} type="search" className="gpsearch" placeholder="Search any game (try “hollow knight” or “gta 6”)" value={q} onChange={(e) => setQ(e.target.value)} enterKeyHint="search" />
        <div className="gplist">
          {qn.length ? (
            found.length || webList.length ? (
              <>
                {found.map(row)}
        {qn.length && webList.length ? (
          <>
            <div className="gphead">Not on HundroRun yet: be the first to write about it</div>
            {webList.map((w) => (
              <button key={w.name} type="button" className="gprow" onClick={() => onNew(w.name, w)}>
                {w.cover ? <img src={w.cover} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="gpnoart">{w.name.slice(0, 1)}</span>}
                <span className="gpname">{w.name}</span>
                {w.year ? <span className="gpn">{w.year}</span> : null}
              </button>
            ))}
          </>
        ) : null}
              </>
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
                Type a name or short name. Any game works: if it isn’t here yet, we’ll find it.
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
