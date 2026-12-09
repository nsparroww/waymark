'use client';
/* eslint-disable @next/next/no-img-element -- pictures are user uploads served straight from Supabase storage */
// One compendium entry on its own page: picture, details, where it is on the map, the guide steps
// that log it, and the rest of its category.
import ShareButton from '@/components/ShareButton';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { ConfirmBox } from '@/components/Feedback';
import { loadEntryTally, setVote, type Tally, type Vote } from '@/lib/feedback';
import MapView, { type GameMap } from '@/components/MapView';
import EntryEditor, { type EditEntry } from '@/components/EntryEditor';
import PlacePin, { savePin } from '@/components/PlacePin';
import { supabaseBrowser } from '@/lib/supabase/client';
import { toggleEntry, type CompData } from '@/lib/compendium';
import { localCollected, moveLocalToAccount, toggleLocal } from '@/lib/localComp';
import { mediaUrl } from '@/lib/media';

export default function EntryPage({ game, data, sectionId, entryKey, userId, gameMap }: { game: { id: string; name: string }; data: CompData; sectionId: string; entryKey: string; userId?: string; gameMap: GameMap | null }) {
  const router = useRouter();
  const [, start] = useTransition();
  const sec = data.sections.find((s) => s.id === sectionId)!;
  const e = sec.entries.find((x) => x.key === entryKey)!;
  const [on, setOn] = useState(data.collected.includes(e.key));
  // not signed in: collected in this browser; signed in: browser ticks move into the account
  useEffect(() => {
    if (!userId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage, read after hydration
      setOn(localCollected(game.id, data).has(e.key));
      return;
    }
    moveLocalToAccount(supabaseBrowser(), game.id, data).then((moved) => {
      if (moved.includes(e.key)) setOn(true);
    });
  }, [userId, game.id, data, e.key]);
  const [editing, setEditing] = useState<EditEntry | null>(null);
  const [msg, setMsg] = useState('');
  const [placing, setPlacing] = useState(false);
  const [conf, setConf] = useState<{ tally: Tally; mine: Vote | 0 }>({ tally: { ups: 0, downs: 0 }, mine: 0 });
  useEffect(() => {
    if (e.unverified) loadEntryTally(game.id, e.id, userId).then(setConf);
  }, [e.unverified, e.id, game.id, userId]);
  const links = data.linked[e.key] || [];
  const i = sec.entries.findIndex((x) => x.key === e.key);
  const prev = sec.entries[i - 1],
    next = sec.entries[i + 1];
  const siblings = sec.entries.filter((x) => x.key !== e.key && (!e.category || x.category === e.category)).slice(0, 8);
  const subcats = Object.fromEntries(data.sections.map((s) => [s.id, [...new Set(s.entries.map((x) => x.category.trim()).filter(Boolean))]]));
  const login = `/login?next=${encodeURIComponent(`/games/${game.id}/compendium/${e.key}`)}`;

  async function toggle() {
    const v = !on;
    setOn(v);
    if (!userId) return toggleLocal(game.id, data, e.key, v);
    try {
      await toggleEntry(supabaseBrowser(), data, e.key, v);
      start(() => router.refresh());
    } catch (err) {
      setOn(!v);
      setMsg((err as Error).message);
    }
  }


  return (
    <div className="wrap entpage" style={{ ['--c' as string]: sec.color }}>
      <div className="entpage-main">
        <div className="entpage-h">
          <span className="badge" style={{ ['--c' as string]: sec.color }}>
            {sec.name}
          </span>
          {e.category ? <span className="tag">{e.category}</span> : null}
          {e.count ? (
            <span className="entcount" style={{ ['--pc' as string]: sec.color }}>
              {e.of ? `#${e.nth} of ${e.of}` : `#${e.nth}`}
            </span>
          ) : null}
          {e.unverified ? (
            <span className="unv" title="Not confirmed yet">
              Unverified
            </span>
          ) : null}
        </div>
        <h1>{e.name}</h1>
        {e.by ? (
          <p className="foundby">
            Found by <Link href={`/u/${encodeURIComponent(e.by)}`}>{e.by}</Link>
          </p>
        ) : null}
        {e.image ? <img className="entpage-img" src={mediaUrl(e.image)} alt={e.name} /> : null}
        {e.location ? (
          <p className="entpage-where">
            <b>Where:</b> {e.location}
          </p>
        ) : null}
        {e.note ? <p>{e.note}</p> : null}
        {e.unverified ? (
          <ConfirmBox
            tally={conf.tally}
            mine={conf.mine}
            signedIn={!!userId}
            login={login}
            what="it"
            onVote={async (v) => {
              const m = await setVote({ entryId: e.id }, v);
              if (!m)
                setConf(({ tally, mine }) => ({
                  mine: v,
                  tally: { ups: tally.ups - (mine === 1 ? 1 : 0) + (v === 1 ? 1 : 0), downs: tally.downs - (mine === -1 ? 1 : 0) + (v === -1 ? 1 : 0) },
                }));
              return m;
            }}
          />
        ) : null}
        {e.details?.length ? (
          <dl className="edl entpage-dl">
            {e.details.map((d, k) => (
              <div key={k}>
                <dt>{d.k}</dt>
                <dd>{d.v}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        <div className="gacts">
          <button type="button" className={`btn ${on ? '' : 'pri'}`} aria-pressed={on} onClick={toggle}>
            {on ? 'Collected: undo' : 'Mark collected'}
          </button>
          <ShareButton title={`${e.name} location · ${game.name}`} path={`/games/${game.id}/compendium/${e.key}`} />
          {e.mine && userId ? (
            <button type="button" className="btn" onClick={() => setEditing({ ...e })}>
              Edit
            </button>
          ) : null}
        </div>
        {msg ? (
          <p className="mute small" role="status">
            {msg}
          </p>
        ) : null}

        <h2 className="entpage-s">In the guides</h2>
        {links.length ? (
          <ul className="entsteps">
            {links.map((l) => (
              <li key={l.gid + l.cid}>
                <Link href={`/guides/${l.gid}#${l.cid}`}>{l.text}</Link>
                <span className="mute small"> · {l.title}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mute">No published guide step logs this yet.</p>
        )}
      </div>

      <aside className="entpage-side">
        {gameMap && e.x != null && e.y != null ? (
          <div className="entpage-map">
            <MapView map={gameMap} pins={[{ id: e.key, x: e.x, y: e.y!, label: e.name, note: e.location, color: sec.color, group: sec.name }]} focus={e.key} quiet />
            <Link className="linkbtn" href={`/games/${game.id}/map?pin=${e.key}`}>
              Open on the full map
            </Link>
          </div>
        ) : (
          <div className="entpage-nomap">
            <p className="mute small">{gameMap ? 'Not on the map yet.' : `${game.name} has no map yet.`}</p>
            {gameMap ? (
              <button type="button" className="btn pri sm" onClick={() => (userId ? setPlacing(true) : router.push(login))}>
                📍 Add it to the map
              </button>
            ) : null}
          </div>
        )}
        <nav className="entnav" aria-label={`More in ${sec.name}`}>
          {prev ? (
            <Link className="btn sm" href={`/games/${game.id}/compendium/${prev.key}`}>
              ← {prev.name}
            </Link>
          ) : (
            <span />
          )}
          {next ? (
            <Link className="btn sm" href={`/games/${game.id}/compendium/${next.key}`}>
              {next.name} →
            </Link>
          ) : null}
        </nav>
        {siblings.length ? (
          <>
            <h2 className="entpage-s">More {e.category || sec.name}</h2>
            <ul className="entsib">
              {siblings.map((x) => (
                <li key={x.key}>
                  <Link href={`/games/${game.id}/compendium/${x.key}`}>
                    {x.image ? <img src={mediaUrl(x.image)} alt="" loading="lazy" /> : <i aria-hidden="true" />}
                    <span>{x.name}</span>
                    {data.collected.includes(x.key) ? <b title="Collected">✓</b> : null}
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </aside>

      {placing && gameMap ? (
        <PlacePin
          map={gameMap}
          name={e.name}
          pins={data.sections.flatMap((s) => s.entries.filter((x) => x.x != null && x.y != null && x.key !== e.key).map((x) => ({ id: x.key, x: x.x!, y: x.y!, label: x.name, color: s.color, group: s.name })))}
          onClose={() => setPlacing(false)}
          onPick={async (s) => {
            const err = await savePin(e.id, s);
            setPlacing(false);
            setMsg(err || 'Added to the map');
            if (!err) start(() => router.refresh());
          }}
        />
      ) : null}
      {editing && userId ? (
        <EntryEditor
          entry={editing}
          userId={userId}
          sections={data.sections.map((s) => ({ id: s.id, name: s.name }))}
          subcats={subcats}
          deleteNote="Guide steps that link to it will show it as an unknown entry."
          map={gameMap}
          pins={data.sections.flatMap((s) => s.entries.filter((x) => x.x != null && x.y != null).map((x) => ({ id: x.key, x: x.x!, y: x.y!, label: x.name, color: s.color, group: s.name })))}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            start(() => router.refresh());
          }}
          onDeleted={() => router.push(`/games/${game.id}/compendium?section=${sec.id}`)}
        />
      ) : null}
    </div>
  );
}
