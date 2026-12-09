'use client';
/* eslint-disable @next/next/no-img-element -- pictures are user uploads served straight from Supabase storage */
import { useEffect, useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';
import { toggleEntry, type CompData } from '@/lib/compendium';
import { localCollected, moveLocalToAccount, toggleLocal } from '@/lib/localComp';
import { keySlug } from '@/lib/format';
import MapView, { type GameMap } from '@/components/MapView';
import EntryEditor, { type EditEntry } from '@/components/EntryEditor';
import { mediaUrl } from '@/lib/media';
import { askTotal, saveTotal } from '@/lib/counts';
import BulkBar from './BulkBar';

const initials = (n: string) => n.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

export default function CompendiumClient({ game, data, userId, initialSection, gameMap }: { game: { id: string; name: string }; data: CompData; userId?: string; initialSection?: string; gameMap?: GameMap | null }) {
  const signedIn = !!userId;
  const router = useRouter();
  const [pending, start] = useTransition();
  const [sec, setSec] = useState(initialSection && data.sections.some((s) => s.id === initialSection) ? initialSection : data.sections[0]?.id);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | 'missing' | 'got'>('all');
  const [err, setErr] = useState('');
  const [collected, setCollected] = useState(() => new Set(data.collected));
  // not signed in: what was collected in this browser; signed in: move those ticks into the account
  useEffect(() => {
    if (!signedIn) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage, read after hydration
      setCollected(localCollected(game.id, data));
      return;
    }
    moveLocalToAccount(supabaseBrowser(), game.id, data).then((moved) => {
      if (moved.length) setCollected((c) => new Set([...c, ...moved]));
    });
  }, [signedIn, game.id, data]);
  const col = data.sections.find((s) => s.id === sec);
  const [showMap, setShowMap] = useState(true);
  const [sub, setSub] = useState('');
  const [editing, setEditing] = useState<EditEntry | null>(null);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const pick = (key: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });
  const stopPicking = () => {
    setPicking(false);
    setPicked(new Set());
  };
  const subcats = useMemo(() => Object.fromEntries(data.sections.map((s) => [s.id, [...new Set(s.entries.map((e) => e.category.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b))])), [data]);
  const subs = col ? subcats[col.id] || [] : [];
  const mapPins = useMemo(
    () => (col?.entries || []).filter((e) => e.x != null && e.y != null).map((e) => ({ id: e.key, x: e.x!, y: e.y!, label: e.name, note: e.location, color: col!.color, group: col!.name, href: `/games/${game.id}/compendium/${e.key}`, image: e.image })),
    [col, game.id],
  );
  const login = `/login?next=${encodeURIComponent(`/games/${game.id}/compendium`)}`;

  const list = useMemo(() => {
    if (!col) return [];
    const t = q.trim().toLowerCase();
    return col.entries.filter((e) => (!sub || e.category.trim() === sub) && (!t || [e.name, e.category, e.location, e.note, ...(e.details || []).map((d) => d.v)].join(' ').toLowerCase().includes(t)) && (filter === 'all' || (filter === 'got') === collected.has(e.key)));
  }, [col, q, filter, collected, sub]);

  async function toggle(key: string) {
    const on = !collected.has(key);
    setCollected((c) => {
      const n = new Set(c);
      if (on) n.add(key);
      else n.delete(key);
      return n;
    });
    if (!signedIn) return toggleLocal(game.id, data, key, on);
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
    if (!name) return setErr('Name the category');
    const { data: row, error } = await supabaseBrowser().from('compendium_sections').insert({ game_id: game.id, name, position: data.sections.length }).select('id').single();
    if (error) return setErr(error.message);
    form.reset();
    setErr('');
    setSub('');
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
    const base = keySlug(name).slice(0, 56) || 'entry';
    let key = base,
      i = 2;
    while (data.entries[key]) key = base + '-' + i++;
    const { error } = await supabaseBrowser()
      .from('compendium_entries')
      .insert({ section_id: col.id, game_id: game.id, key, name, category: String(f.get('category') || '').trim(), location: String(f.get('location') || '').trim(), note: String(f.get('note') || '').trim() });
    if (error) return setErr(error.message);
    form.reset();
    setErr('');
    start(() => router.refresh());
  }

  async function setTotal() {
    if (!col) return;
    const what = sub || col.name;
    const n = askTotal(what, col.totals[sub]);
    if (n === undefined) return;
    const res = await saveTotal(col.id, col.totals, sub, n);
    if (typeof res === 'string') return setErr(res);
    setErr('');
    start(() => router.refresh());
  }

  async function renameCategory() {
    if (!col) return;
    const name = prompt('Rename this category', col.name)?.trim();
    if (!name || name === col.name) return;
    const { error } = await supabaseBrowser().from('compendium_sections').update({ name: name.slice(0, 80) }).eq('id', col.id);
    if (error) return setErr(error.message);
    start(() => router.refresh());
  }

  async function deleteCategory() {
    if (!col) return;
    if (col.entries.some((e) => !e.mine)) return setErr('Other people have added entries to this category, so it cannot be deleted.');
    if (!confirm(`Delete the category “${col.name}”${col.entries.length ? ` and its ${col.entries.length} entr${col.entries.length === 1 ? 'y' : 'ies'}` : ''}?`)) return;
    const { error } = await supabaseBrowser().from('compendium_sections').delete().eq('id', col.id);
    if (error) return setErr(error.message);
    setSec(data.sections.find((s) => s.id !== col.id)?.id || '');
    start(() => router.refresh());
  }

  return (
    <div className="wrap" style={{ paddingBlock: '20px 0' }} aria-busy={pending}>
      {!signedIn ? (
        <p className="note" style={{ marginTop: 0 }}>
          What you collect is saved in this browser. <Link href={login}>Sign in</Link> to keep it on every device and to add entries.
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
              <button key={s.id} type="button" className="chip" aria-pressed={s.id === sec} style={{ ['--c' as string]: s.color }} onClick={() => { setSec(s.id); setQ(''); setSub(''); stopPicking(); }}>
                <i />
                {s.name}&nbsp;
                <span style={{ opacity: 0.75 }}>{`${s.entries.filter((e) => collected.has(e.key)).length}/${s.entries.length}`}</span>
              </button>
            ))}
          </div>
          <div className="ctool">
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${col?.name || ''}`} aria-label="Search entries" />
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
          </div>
          {col && (col.totals[sub] || (!sub && col.totals[''])) ? (
            <p className="totline">
              <b>{col.entries.filter((e) => !sub || e.category.trim() === sub).length}</b> of <b>{col.totals[sub] || col.totals['']}</b> {sub || col.name} found so far
              {col.mine ? (
                <button type="button" className="linkbtn" onClick={setTotal}>
                  Change total
                </button>
              ) : null}
            </p>
          ) : null}
          {col ? (
            <div className="subbar">
              {subs.length ? (
                <div className="chips subchips" role="group" aria-label="Sub-category">
                  <button type="button" className="chip" aria-pressed={!sub} onClick={() => setSub('')}>
                    All
                  </button>
                  {subs.map((n) => (
                    <button key={n} type="button" className="chip" aria-pressed={sub === n} onClick={() => setSub(sub === n ? '' : n)}>
                      {n} <span style={{ opacity: 0.7 }}>{col!.entries.filter((e) => e.category.trim() === n).length}{col!.totals[n] ? `/${col!.totals[n]}` : ''}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <span />
              )}
              {col ? (
                <span className="subbar-a">
                  <Link className="linkbtn" href={`/games/${game.id}/checklist?section=${col.id}${sub ? `&sub=${encodeURIComponent(sub)}` : ''}`}>
                    ☑ Checklist
                  </Link>
                  {col.entries.some((e) => e.mine) ? (
                    <button type="button" className="linkbtn" aria-pressed={picking} onClick={() => (picking ? stopPicking() : setPicking(true))}>
                      {picking ? 'Done selecting' : 'Select'}
                    </button>
                  ) : null}
                  {col.mine && !col.totals[sub] && !(sub ? false : col.totals['']) ? (
                    <button type="button" className="linkbtn" onClick={setTotal} title="Steps then show 3/53 on their own">
                      Set total{sub ? ` for ${sub}` : ''}
                    </button>
                  ) : null}
                  {col.mine ? (
                    <>
                  <button type="button" className="linkbtn" onClick={renameCategory}>
                    Rename category
                  </button>
                  <button type="button" className="linkbtn" onClick={deleteCategory}>
                    Delete
                  </button>
                    </>
                  ) : null}
                </span>
              ) : null}
            </div>
          ) : null}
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
              {showMap ? <MapView map={gameMap} pins={mapPins} isFound={(k) => collected.has(k)} toggleFound={(k) => void toggle(k)} /> : null}
            </div>
          ) : null}
          <div className="egrid">
            {list.length ? (
              list.map((e) => {
                const on = collected.has(e.key),
                  links = data.linked[e.key] || [];
                return (
                  <div key={e.key} className={`ent ${on ? 'got' : ''}${picking && picked.has(e.key) ? ' picked' : ''}`} style={{ ['--c' as string]: col!.color }}>
                    {picking && e.mine ? (
                      <label className="entpick">
                        <input type="checkbox" checked={picked.has(e.key)} onChange={() => pick(e.key)} aria-label={`Select ${e.name}`} />
                      </label>
                    ) : null}
                    {e.image ? <img className="ent-img" src={mediaUrl(e.image)} alt="" loading="lazy" /> : null}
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
                          <Link className="entlink" href={`/games/${game.id}/compendium/${e.key}`}>
                            {e.name}
                          </Link>
                          {e.count ? (
                            <span className="entcount" style={{ ['--pc' as string]: col!.color }} title={e.of ? `Number ${e.nth} of ${e.of}` : `Number ${e.nth}`}>
                              {e.count}
                            </span>
                          ) : null}
                          {e.unverified ? (
                            <span className="unv" title="Not confirmed yet">
                              Unverified
                            </span>
                          ) : null}
                        </h3>
                        <div className="mute" style={{ fontSize: 14.5 }}>
                          {e.category}
                          {e.by && !e.mine ? (
                            <span className="foundby-s">
                              {e.category ? ' · ' : ''}found by <Link href={`/u/${encodeURIComponent(e.by)}`}>{e.by}</Link>
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>
                    {e.location ? (
                      <p>
                        <b>Where:</b> {e.location}
                      </p>
                    ) : null}
                    {e.note ? <p className="mute">{e.note}</p> : null}
                    {e.details?.length ? (
                      <dl className="edl">
                        {e.details.map((d, i) => (
                          <div key={i}>
                            <dt>{d.k}</dt>
                            <dd>{d.v}</dd>
                          </div>
                        ))}
                      </dl>
                    ) : null}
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
                      <button type="button" className={`btn sm ${on ? '' : 'pri'}`} aria-pressed={on} onClick={() => toggle(e.key)}>
                        {on ? 'Collected: undo' : 'Mark collected'}
                      </button>
                      {e.mine ? (
                        <button type="button" className="btn sm" onClick={() => setEditing({ ...e })}>
                          Edit
                        </button>
                      ) : null}
                      <code>@entry({e.key})</code>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="empty">{col?.entries.length ? 'Nothing matches this filter.' : 'This category is empty. Add its first entry below.'}</div>
            )}
          </div>
        </>
      ) : (
        <div className="empty">No compendium for {game.name} yet. Create the first category below: animals, birds, weapons, outfits, recipes, anything players collect.</div>
      )}

      <details className="cadd" open={!data.sections.length}>
        <summary>Add to this compendium</summary>
        {err ? (
          <p className="err danger" role="alert">
            {err}
          </p>
        ) : null}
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
                  <label htmlFor="fe-c">Sub-category (optional)</label>
                  <input type="text" id="fe-c" name="category" maxLength={60} placeholder="For example: Pistols" list="fe-subs" />
                  <datalist id="fe-subs">
                    {subs.map((n) => (
                      <option key={n} value={n} />
                    ))}
                  </datalist>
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
                <p className="mute" style={{ fontSize: 14.5, margin: 0 }}>
                  Add a picture and more info (style, era, price…) with Edit on the card once it is added.
                </p>
              </form>
            ) : null}
            <form onSubmit={addSection}>
              <h3>New category</h3>
              <div className="field">
                <label htmlFor="fc-n">Category name</label>
                <input type="text" id="fc-n" name="name" maxLength={80} placeholder="Animals, Birds, Weapons, Outfits…" />
              </div>
              <button className="btn pri" type="submit">
                Create category
              </button>
              <p className="mute" style={{ fontSize: 14.5, margin: 0 }}>
                Guide writers link a checklist step to an entry with its tag, shown on each card, such as @entry(grey-heron). Ticking the step then logs the entry.
              </p>
            </form>
          </div>
        ) : (
          <p>
            <Link href={login}>Sign in</Link> to add categories and entries.
          </p>
        )}
      </details>
      {picking ? <div className="picking-pad" /> : null}
      {picking && col ? (
        <BulkBar
          sections={data.sections.map((s) => ({ id: s.id, name: s.name }))}
          subs={subs}
          section={col.id}
          shown={list.filter((e) => e.mine).map((e) => e.key)}
          picked={col.entries.filter((e) => picked.has(e.key))}
          setPicked={setPicked}
          onDone={(msg, moved) => {
            setErr('');
            setPicked(new Set());
            if (moved) setSec(moved);
            if (msg) alert(msg);
            start(() => router.refresh());
          }}
          onError={setErr}
          onClose={stopPicking}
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
          pins={mapPins}
          onClose={() => setEditing(null)}
          onSaved={(n) => {
            setEditing(null);
            if (n.sectionId !== sec) setSec(n.sectionId);
            start(() => router.refresh());
          }}
          onDeleted={() => {
            setEditing(null);
            start(() => router.refresh());
          }}
        />
      ) : null}
    </div>
  );
}
