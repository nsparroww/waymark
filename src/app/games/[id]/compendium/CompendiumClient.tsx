'use client';
import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';
import { toggleEntry, type CompData } from '@/lib/compendium';
import { slug } from '@/lib/format';
import MapView, { type GameMap } from '@/components/MapView';

const initials = (n: string) => n.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

export default function CompendiumClient({ game, data, signedIn, initialSection, gameMap }: { game: { id: string; name: string }; data: CompData; signedIn: boolean; initialSection?: string; gameMap?: GameMap | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [sec, setSec] = useState(initialSection && data.sections.some((s) => s.id === initialSection) ? initialSection : data.sections[0]?.id);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | 'missing' | 'got'>('all');
  const [err, setErr] = useState('');
  const [collected, setCollected] = useState(() => new Set(data.collected));
  const col = data.sections.find((s) => s.id === sec);
  const [showMap, setShowMap] = useState(true);
  const mapPins = useMemo(
    () => (col?.entries || []).filter((e) => e.x != null && e.y != null).map((e) => ({ id: e.key, x: e.x!, y: e.y!, label: e.name, note: e.location, color: col!.color, group: col!.name })),
    [col],
  );
  const login = `/login?next=${encodeURIComponent(`/games/${game.id}/compendium`)}`;

  const list = useMemo(() => {
    if (!col) return [];
    const t = q.trim().toLowerCase();
    return col.entries.filter((e) => (!t || [e.name, e.category, e.location].join(' ').toLowerCase().includes(t)) && (filter === 'all' || (filter === 'got') === collected.has(e.key)));
  }, [col, q, filter, collected]);

  async function toggle(key: string) {
    const on = !collected.has(key);
    setCollected((c) => {
      const n = new Set(c);
      if (on) n.add(key);
      else n.delete(key);
      return n;
    });
    try {
      await toggleEntry(supabaseBrowser(), data, key, on);
      start(() => router.refresh());
    } catch (e) {
      setErr((e as Error).message);
      setCollected(new Set(data.collected));
    }
  }

  async function addSection(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const name = String(new FormData(form).get('name') || '').trim();
    if (!name) return setErr('Name the section');
    const { data: row, error } = await supabaseBrowser().from('compendium_sections').insert({ game_id: game.id, name, position: data.sections.length }).select('id').single();
    if (error) return setErr(error.message);
    form.reset();
    setErr('');
    setSec(row.id);
    start(() => router.refresh());
  }

  async function addEntry(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!col) return;
    const form = e.currentTarget;
    const f = new FormData(form);
    const name = String(f.get('name') || '').trim();
    if (!name) return setErr('Give the entry a name');
    let key = slug(name),
      i = 2;
    while (data.entries[key]) key = slug(name) + '-' + i++;
    const { error } = await supabaseBrowser()
      .from('compendium_entries')
      .insert({ section_id: col.id, game_id: game.id, key, name, category: String(f.get('category') || '').trim(), location: String(f.get('location') || '').trim(), note: String(f.get('note') || '').trim() });
    if (error) return setErr(error.message);
    form.reset();
    setErr('');
    start(() => router.refresh());
  }

  return (
    <div className="wrap" style={{ paddingBlock: '20px 0' }} aria-busy={pending}>
      {!signedIn ? (
        <p className="note" style={{ marginTop: 0 }}>
          <Link href={login}>Sign in</Link> to track what you have collected and to add entries.
        </p>
      ) : null}
      {err ? (
        <p className="err danger" role="alert">
          {err}
        </p>
      ) : null}
      {data.sections.length ? (
        <>
          <div className="chips ctabs">
            {data.sections.map((s) => (
              <button key={s.id} type="button" className="chip" aria-pressed={s.id === sec} style={{ ['--c' as string]: s.color }} onClick={() => { setSec(s.id); setQ(''); }}>
                <i />
                {s.name}&nbsp;
                <span style={{ opacity: 0.75 }}>{signedIn ? `${s.entries.filter((e) => collected.has(e.key)).length}/${s.entries.length}` : s.entries.length}</span>
              </button>
            ))}
          </div>
          <div className="ctool">
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${col?.name || ''}`} aria-label="Search entries" />
            {signedIn ? (
              <div className="seg" role="group" aria-label="Filter">
                {(
                  [
                    ['all', 'All'],
                    ['missing', 'Missing'],
                    ['got', 'Collected'],
                  ] as const
                ).map(([k, l]) => (
                  <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>
                    {l}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          {gameMap && mapPins.length ? (
            <div className="cmap">
              <div className="cmap-h">
                <b>
                  {mapPins.length} of {col?.entries.length} on the map
                </b>
                <Link className="linkbtn" href={`/games/${game.id}/map?section=${col?.id}`}>
                  Full-screen map
                </Link>
                <button type="button" className="linkbtn" onClick={() => setShowMap((v) => !v)}>
                  {showMap ? 'Hide map' : 'Show map'}
                </button>
              </div>
              {showMap ? <MapView map={gameMap} pins={mapPins} isFound={signedIn ? (k) => collected.has(k) : undefined} toggleFound={signedIn ? (k) => void toggle(k) : undefined} /> : null}
            </div>
          ) : null}
          <div className="egrid">
            {list.length ? (
              list.map((e) => {
                const on = collected.has(e.key),
                  links = data.linked[e.key] || [];
                return (
                  <div key={e.key} className={`ent ${on ? 'got' : ''}`} style={{ ['--c' as string]: col!.color }}>
                    <div className="eh">
                      <span className="ei">
                        {on ? (
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" aria-hidden="true">
                            <path d="M5 12l5 5 9-10" />
                          </svg>
                        ) : (
                          initials(e.name)
                        )}
                      </span>
                      <div>
                        <h3>
                          {e.name}
                          {e.unverified ? (
                            <span className="unv" title="Not confirmed yet">
                              Unverified
                            </span>
                          ) : null}
                        </h3>
                        <div className="mute" style={{ fontSize: 14.5 }}>
                          {e.category}
                        </div>
                      </div>
                    </div>
                    {e.location ? (
                      <p>
                        <b>Where:</b> {e.location}
                      </p>
                    ) : null}
                    {e.note ? <p className="mute">{e.note}</p> : null}
                    {links.length ? (
                      <p className="lk">
                        <span className="mute" style={{ fontSize: 14 }}>
                          Logged by the step:
                        </span>
                        {links.map((l) => (
                          <Link key={l.gid + l.cid} href={`/guides/${l.gid}`}>
                            {l.text}
                          </Link>
                        ))}
                      </p>
                    ) : (
                      <p className="mute" style={{ fontSize: 14 }}>
                        No guide step links here yet.
                      </p>
                    )}
                    <div className="foot">
                      {signedIn ? (
                        <button type="button" className={`btn sm ${on ? '' : 'pri'}`} aria-pressed={on} onClick={() => toggle(e.key)}>
                          {on ? 'Collected: undo' : 'Mark collected'}
                        </button>
                      ) : (
                        <Link className="btn sm" href={login}>
                          Sign in to track
                        </Link>
                      )}
                      <code>@entry({e.key})</code>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="empty">{col?.entries.length ? 'Nothing matches this filter.' : 'This section is empty. Add its first entry below.'}</div>
            )}
          </div>
        </>
      ) : (
        <div className="empty">No compendium for {game.name} yet. Create the first section below: animals, birds, weapons, outfits, recipes, anything players collect.</div>
      )}

      <details className="cadd" open={!data.sections.length}>
        <summary>Add to this compendium</summary>
        {signedIn ? (
          <div className="cforms">
            {col ? (
              <form onSubmit={addEntry}>
                <h3>New entry in {col.name}</h3>
                <div className="field">
                  <label htmlFor="fe-n">Name</label>
                  <input type="text" id="fe-n" name="name" maxLength={120} placeholder="For example: Choir crow" />
                </div>
                <div className="field">
                  <label htmlFor="fe-c">Category</label>
                  <input type="text" id="fe-c" name="category" maxLength={60} placeholder="For example: Bird" />
                </div>
                <div className="field">
                  <label htmlFor="fe-w">Where to find it</label>
                  <input type="text" id="fe-w" name="location" maxLength={200} />
                </div>
                <div className="field">
                  <label htmlFor="fe-o">Notes (optional)</label>
                  <input type="text" id="fe-o" name="note" maxLength={300} />
                </div>
                <button className="btn pri" type="submit">
                  Add entry
                </button>
              </form>
            ) : null}
            <form onSubmit={addSection}>
              <h3>New section</h3>
              <div className="field">
                <label htmlFor="fc-n">Section name</label>
                <input type="text" id="fc-n" name="name" maxLength={80} placeholder="Animals, Birds, Weapons, Outfits…" />
              </div>
              <button className="btn pri" type="submit">
                Create section
              </button>
              <p className="mute" style={{ fontSize: 14.5, margin: 0 }}>
                Guide writers link a checklist step to an entry with its tag, shown on each card, such as @entry(grey-heron). Ticking the step then logs the entry.
              </p>
            </form>
          </div>
        ) : (
          <p>
            <Link href={login}>Sign in</Link> to add sections and entries.
          </p>
        )}
      </details>
    </div>
  );
}
