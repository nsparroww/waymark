'use client';
// Full-screen interactive map: every compendium entry with a position, filterable by section, searchable,
// with "mark found" that syncs with the compendium and the guides' checklists.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useState } from 'react';
import MapView, { type GameMap } from '@/components/MapView';
import { supabaseBrowser } from '@/lib/supabase/client';
import { toggleEntry, type CompData } from '@/lib/compendium';

export default function MapPage({
  game,
  map,
  data,
  signedIn,
  initialSection,
  initialFocus,
}: {
  game: { id: string; name: string };
  map: GameMap;
  data: CompData;
  signedIn: boolean;
  initialSection?: string;
  initialFocus?: string;
}) {
  const [off, setOff] = useState<Set<string>>(() => (initialSection ? new Set(data.sections.filter((s) => s.id !== initialSection).map((s) => s.id)) : new Set()));
  const [q, setQ] = useState('');
  const [hideFound, setHideFound] = useState(false);
  const [collected, setCollected] = useState(() => new Set(data.collected));
  const [focus, setFocus] = useState<string | null>(initialFocus || null);
  const [panel, setPanel] = useState(false);
  const [err, setErr] = useState('');
  const router = useRouter();

  const placed = useMemo(() => data.sections.flatMap((s) => s.entries.filter((e) => e.x != null && e.y != null).map((e) => ({ e, s }))), [data]);
  const term = q.trim().toLowerCase();
  const pins = useMemo(
    () =>
      placed
        .filter(({ e, s }) => !off.has(s.id) && (!hideFound || !collected.has(e.key)) && (!term || `${e.name} ${e.location}`.toLowerCase().includes(term)))
        .map(({ e, s }) => ({ id: e.key, x: e.x!, y: e.y!, label: e.name, note: [e.location, e.note].filter(Boolean).join(' · '), color: s.color, group: e.category ? `${s.name} · ${e.category}` : s.name, href: `/games/${game.id}/compendium/${e.key}`, image: e.image })),
    [placed, off, hideFound, collected, term, game.id],
  );
  const matches = term ? pins.slice(0, 8) : [];

  const isFound = useCallback((k: string) => collected.has(k), [collected]);
  const toggleFound = useCallback(
    async (k: string) => {
      if (!signedIn) {
        router.push(`/login?next=${encodeURIComponent(`/games/${game.id}/map`)}`);
        return;
      }
      const on = !collected.has(k);
      setCollected((c) => {
        const n = new Set(c);
        if (on) n.add(k);
        else n.delete(k);
        return n;
      });
      try {
        await toggleEntry(supabaseBrowser(), data, k, on);
      } catch (e) {
        setErr((e as Error).message);
        setCollected(new Set(collected));
      }
    },
    [signedIn, collected, data, game.id, router],
  );

  const flip = (id: string) =>
    setOff((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div className="mappage">
      <aside className={'mapside' + (panel ? ' open' : '')}>
        <div className="crumb">
          <Link href={`/games/${game.id}`}>{game.name}</Link> / <Link href={`/games/${game.id}/compendium`}>Compendium</Link>
        </div>
        <h1>{game.name} map</h1>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the map" aria-label="Search the map" />
        {matches.length ? (
          <ul className="mapfind">
            {matches.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => {
                    setFocus(null);
                    requestAnimationFrame(() => setFocus(p.id));
                    setPanel(false);
                  }}
                >
                  <i style={{ background: p.color }} /> {p.label}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mapcats">
          <div className="mapcats-h">
            <b>Categories</b>
            <span>
              <button type="button" className="linkbtn" onClick={() => setOff(new Set())}>
                All
              </button>
              <button type="button" className="linkbtn" onClick={() => setOff(new Set(data.sections.map((s) => s.id)))}>
                None
              </button>
            </span>
          </div>
          {data.sections.map((s) => {
            const on = s.entries.filter((e) => e.x != null);
            const got = on.filter((e) => collected.has(e.key)).length;
            return (
              <label key={s.id} className={'mapcat' + (off.has(s.id) ? ' off' : '')} style={{ ['--c' as string]: s.color }}>
                <input type="checkbox" checked={!off.has(s.id)} onChange={() => flip(s.id)} />
                <i />
                <span>{s.name}</span>
                <small>{signedIn ? `${got}/${on.length}` : on.length}</small>
              </label>
            );
          })}
        </div>
        {signedIn ? (
          <label className="unvtog">
            <input type="checkbox" checked={hideFound} onChange={(e) => setHideFound(e.target.checked)} /> Hide what I have found
          </label>
        ) : (
          <p className="mute small">
            <Link href={`/login?next=${encodeURIComponent(`/games/${game.id}/map`)}`}>Sign in</Link> to mark things found. It syncs with the compendium and guide checklists.
          </p>
        )}
        {err ? <p className="err small">{err}</p> : null}
        <p className="mute small">
          {placed.length} of {Object.keys(data.entries).length} compendium entries are on the map. Tap a pin for details.
        </p>
      </aside>
      <button type="button" className="btn mapside-t" onClick={() => setPanel((v) => !v)} aria-expanded={panel}>
        {panel ? 'Show map' : `Filters · ${pins.length}`}
      </button>
      <MapView map={map} pins={pins} isFound={isFound} toggleFound={toggleFound} focus={focus} className="full" />
    </div>
  );
}
