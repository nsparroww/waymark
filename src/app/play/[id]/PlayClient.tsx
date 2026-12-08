'use client';
// Play mode: write a guide while playing. Every tap appends to a private draft and saves at once.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Cover } from '@/components/bits';
import { COMP_COLORS, render } from '@/lib/format';
import { parseNotes } from '@/lib/shorthand';
import { uniqueId, uploadImage } from '@/lib/upload';
import { tileAndUpload } from '@/lib/tiler';
import type { EntryInfo, Game } from '@/lib/types';
import MapView, { type GameMap } from '@/components/MapView';
import { addCollectible, addImage, appendLines, pasteNotes, placeEntry, publishDraft, renameDraft, setGameMap, undoLast, type NewEntry, type PlayResult } from '../actions';

type Mode = 'mission' | 'step' | 'collect' | 'warn' | 'tip' | 'note' | 'photo' | 'paste' | 'map';
type Undo = { text: string; keys?: string[]; imageKey?: string; label: string };

const MODES: { k: Mode; label: string; icon: string; hint: string }[] = [
  { k: 'step', label: 'Step', icon: '✓', hint: 'Drive to the marina and talk to Cal' },
  { k: 'collect', label: 'Compendium', icon: '◆', hint: 'Name, e.g. Hidden package #4' },
  { k: 'mission', label: 'Mission', icon: '#', hint: 'Mission 3 – Name of the mission' },
  { k: 'warn', label: 'Missable', icon: '!', hint: 'What can be missed, and when it is lost' },
  { k: 'photo', label: 'Photo', icon: '▣', hint: '' },
  { k: 'tip', label: 'Tip', icon: '»', hint: 'A shortcut, a trick, an easier way' },
  { k: 'note', label: 'Text', icon: '¶', hint: 'Any explanation or story context' },
  { k: 'paste', label: 'Notes', icon: '⇣', hint: '' },
  { k: 'map', label: 'Map', icon: '⌖', hint: '' },
];
const SECTION_IDEAS = ['Collectibles', 'Story missions', 'Side missions', 'Activities', 'Vehicles', 'Weapons', 'Outfits', 'Trophies'];

export default function PlayClient({
  userId,
  guide,
  game,
  sections: initialSections,
  entries: initialEntries,
  gameMap,
}: {
  userId: string;
  guide: { id: string; title: string; body: string; images: Record<string, string>; status: string; gameId: string };
  game: Pick<Game, 'id' | 'name' | 'art' | 'cover_url'>;
  sections: { id: string; name: string }[];
  entries: NewEntry[];
  gameMap: (GameMap & { mine: boolean }) | null;
}) {
  const router = useRouter();
  const [body, setBody] = useState(guide.body);
  const [images, setImages] = useState(guide.images);
  const [title, setTitle] = useState(guide.title);
  const [status, setStatus] = useState(guide.status);
  const [sections, setSections] = useState(initialSections);
  const [entries, setEntries] = useState(initialEntries);
  const [mode, setMode] = useState<Mode | null>(null);
  const [text, setText] = useState('');
  const [unv, setUnv] = useState(false);
  const [toComp, setToComp] = useState(false);
  const [col, setCol] = useState({ section: '', newSection: '', location: '', note: '' });
  const [busy, setBusy] = useState(false);
  const [undo, setUndo] = useState<Undo[]>([]);
  const [gmap, setGmap] = useState(gameMap);
  const [spot, setSpot] = useState<{ x: number; y: number } | null>(null);
  const [picking, setPicking] = useState(false);
  const [pickSpot, setPickSpot] = useState<{ x: number; y: number } | null>(null);
  const [placeKey, setPlaceKey] = useState('');
  const [tileProg, setTileProg] = useState<{ done: number; total: number; stage: string } | null>(null);
  const mapFileRef = useRef<HTMLInputElement>(null);
  const [toastMsg, setToastMsg] = useState('');
  const toastT = useRef<ReturnType<typeof setTimeout>>(undefined);
  const inputRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const toast = useCallback((m: string) => {
    setToastMsg(m);
    clearTimeout(toastT.current);
    toastT.current = setTimeout(() => setToastMsg(''), 2600);
  }, []);

  // Remember the last compendium section used, per game.
  const SEC_KEY = 'wm:play:section:' + game.id;
  useEffect(() => {
    const s = localStorage.getItem(SEC_KEY);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage, read after hydration
    if (s) setCol((c) => ({ ...c, section: s }));
  }, [SEC_KEY]);

  const entryMap = useMemo(() => {
    const color = new Map(sections.map((s, i) => [s.id, { name: s.name, color: COMP_COLORS[i % COMP_COLORS.length] }]));
    const m: Record<string, EntryInfo> = {};
    for (const e of entries) {
      const s = color.get(e.sectionId);
      if (s) m[e.key] = { ...e, sectionName: s.name, color: s.color };
    }
    return m;
  }, [sections, entries]);
  const pins = useMemo(() => {
    const color = new Map(sections.map((s, i) => [s.id, { name: s.name, color: COMP_COLORS[i % COMP_COLORS.length] }]));
    return entries.filter((e) => e.x != null && e.y != null).map((e) => ({ id: e.key, x: e.x!, y: e.y!, label: e.name, note: e.location, color: color.get(e.sectionId)?.color, group: color.get(e.sectionId)?.name }));
  }, [entries, sections]);
  const unplaced = entries.filter((e) => e.x == null);
  const r = useMemo(() => render({ id: guide.id, game_id: guide.gameId, title, body, pins: [], images, map: null }, entryMap), [guide.id, guide.gameId, title, body, images, entryMap]);
  const missables = (body.match(/^:::warn/gm) || []).length;
  const linked = Object.keys(r.entryChecks).length;
  const unverified = (body.match(/^[-*] \[[ x]\] \?\s/gim) || []).length;

  const scrollEnd = () => requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }));

  function apply(res: PlayResult, u?: Undo) {
    if (res.error) {
      toast(res.error);
      return false;
    }
    if (res.body !== undefined) setBody(res.body);
    if (res.images) setImages(res.images);
    if (res.sections?.length) setSections((s) => [...s, ...res.sections!]);
    if (res.entries?.length) setEntries((e) => [...e.filter((x) => !res.entries!.some((n) => n.key === x.key)), ...res.entries!]);
    if (u) setUndo((s) => [...s.slice(-19), u]);
    scrollEnd();
    return true;
  }

  function open(m: Mode) {
    if (m === 'photo') {
      fileRef.current?.click();
      return;
    }
    setMode((cur) => (cur === m ? null : m));
    setText('');
    setUnv(false);
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  const markup = (m: Mode, t: string) => {
    const one = t.replace(/\s*\n\s*/g, ' ').trim();
    if (m === 'mission') return `# ${one}`;
    if (m === 'step') return `- [ ] ${unv ? '? ' : ''}${one}`;
    if (m === 'warn') return `:::warn\n${t.trim()}\n:::`;
    if (m === 'tip') return `> ${one}`;
    return `\n${t.trim()}\n`;
  };

  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    if (!mode || busy) return;
    const t = text.trim();
    if (!t) return;
    setBusy(true);
    try {
      if (mode === 'collect' || (mode === 'step' && toComp)) {
        const section = col.section === '__new' ? col.newSection.trim() : col.section;
        if (!section) {
          toast('Pick a compendium section first.');
          return;
        }
        const res = await addCollectible(guide.id, { section, name: t, location: col.location, note: col.note, unverified: unv, x: spot?.x ?? null, y: spot?.y ?? null });
        if (apply(res, res.added ? { text: res.added, keys: res.keys, label: 'collectible' } : undefined)) {
          const sid = res.sections?.[0]?.id || (col.section === '__new' ? sections.find((s) => s.name.toLowerCase() === section.toLowerCase())?.id : col.section);
          if (sid) {
            localStorage.setItem(SEC_KEY, sid);
            setCol({ section: sid, newSection: '', location: '', note: '' });
          } else setCol((c) => ({ ...c, location: '', note: '' }));
          setText('');
          setUnv(false);
          setSpot(null);
          if (res.reused && res.entries?.length) setEntries((e) => e.map((x) => (x.key === res.entries![0].key ? res.entries![0] : x)));
          toast(res.reused ? 'Already in the compendium, linked this step to it' : `Added to the compendium${res.entries?.[0]?.unverified ? ' (unverified)' : ''}`);
        }
      } else if (mode === 'paste') {
        const section = col.section === '__new' ? col.newSection.trim() || 'Collectibles' : sections.find((s) => s.id === col.section)?.name || 'Collectibles';
        const res = await pasteNotes(guide.id, t, section);
        if (apply(res, res.added ? { text: res.added, keys: res.keys, label: 'pasted notes' } : undefined)) {
          setText('');
          setMode(null);
          toast(`Notes added${res.entries?.length ? `, ${res.entries.length} collectible${res.entries.length === 1 ? '' : 's'} in the compendium` : ''}`);
        }
      } else {
        const add = markup(mode, t);
        const res = await appendLines(guide.id, add);
        if (apply(res, { text: add, label: MODES.find((x) => x.k === mode)!.label.toLowerCase() })) {
          setText('');
          setUnv(false);
          if (mode === 'mission') setMode('step');
        }
      }
    } finally {
      setBusy(false);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }

  async function onPhotos(files: FileList | null) {
    for (const f of [...(files || [])]) {
      if (!f.type.startsWith('image/')) continue;
      try {
        toast('Uploading photo…');
        const { path } = await uploadImage(userId, f, 1600);
        const key = 'i' + uniqueId();
        const res = await addImage(guide.id, key, path, '');
        if (apply(res, res.added ? { text: res.added, imageKey: key, label: 'photo' } : undefined)) toast('Photo added. Tap Text to caption it.');
      } catch (e) {
        toast((e as Error).message);
      }
    }
    if (fileRef.current) fileRef.current.value = '';
  }

  /** Small images become a single map image; big ones (4,000 px and up) are cut into zoom tiles first. */
  async function onMapFile(files: FileList | null) {
    const f = files?.[0];
    if (mapFileRef.current) mapFileRef.current.value = '';
    if (!f || !f.type.startsWith('image/')) return;
    try {
      const probe = await createImageBitmap(f);
      const big = Math.max(probe.width, probe.height) >= 4000;
      probe.close();
      let res;
      if (big) {
        setTileProg({ done: 0, total: 1, stage: 'Reading the image' });
        const t = await tileAndUpload(userId, game.id, f, (done, total, stage) => setTileProg({ done, total, stage }));
        res = await setGameMap(game.id, t.preview, t.width, t.height, { tiles: t.tiles, maxZoom: t.maxZoom });
      } else {
        toast('Uploading the map…');
        const { path, w, h } = await uploadImage(userId, f, 3200);
        res = await setGameMap(game.id, path, w, h);
      }
      if (res.error) toast(res.error);
      else {
        setGmap({ ...res.map!, heightPx: res.map!.heightPx, mine: true });
        toast(big ? 'High-detail map saved.' : 'Map saved. Tap a spot to place things on it.');
      }
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setTileProg(null);
    }
  }

  async function placeExisting(x: number, y: number) {
    if (!placeKey) return;
    const res = await placeEntry(game.id, placeKey, x, y);
    if (res.error) return toast(res.error);
    setEntries((e) => e.map((v) => (v.key === placeKey ? res.entry! : v)));
    toast(`Placed ${res.entry!.name}`);
    setPlaceKey(unplaced.find((u) => u.key !== placeKey)?.key || '');
  }

  async function doUndo() {
    const last = undo[undo.length - 1];
    if (!last || busy) return;
    setBusy(true);
    const res = await undoLast(guide.id, last.text, last.keys, last.imageKey);
    setBusy(false);
    if (apply(res)) {
      setUndo((s) => s.slice(0, -1));
      if (last.keys?.length) setEntries((e) => e.filter((x) => !last.keys!.includes(x.key)));
      toast(`Removed the last ${last.label}`);
    }
  }

  async function saveTitle() {
    if (title.trim() === guide.title) return;
    const res = await renameDraft(guide.id, title);
    toast(res.error || 'Title saved');
  }

  async function publish() {
    if (!confirm('Publish this guide? Everyone will be able to read it. You can keep adding to it afterwards.')) return;
    setBusy(true);
    const res = await publishDraft(guide.id);
    setBusy(false);
    if (res.error) toast(res.error);
    else {
      setStatus('published');
      toast('Published');
      router.refresh();
    }
  }

  const pastePreview = useMemo(() => {
    if (mode !== 'paste' || !text.trim()) return null;
    const p = parseNotes(text);
    const s = p.lines.filter((l) => typeof l === 'string');
    return {
      steps: s.filter((l) => /^- \[ \]/.test(l as string)).length,
      missions: s.filter((l) => /^#/.test(l as string)).length,
      warns: s.filter((l) => l === ':::warn').length,
      unv: s.filter((l) => /^- \[ \] \?/.test(l as string)).length,
      collect: p.lines.length - s.length,
    };
  }, [mode, text]);

  const current = MODES.find((m) => m.k === mode);
  const needsSection = mode === 'collect' || (mode === 'step' && toComp) || (mode === 'paste' && (pastePreview?.collect || 0) > 0);

  return (
    <div className="play">
      <header className="playhead">
        <div className="wrap">
          <Cover game={game} className="thumb" />
          <div className="ph-main">
            <div className="crumb">
              <Link href={`/games/${game.id}`}>{game.name}</Link> · {status === 'draft' ? <b className="draftchip">Draft, only you can see it</b> : <b className="pubchip">Published</b>}
            </div>
            <input className="ph-title" value={title} onChange={(e) => setTitle(e.target.value)} onBlur={saveTitle} aria-label="Guide title" maxLength={160} />
            <div className="ph-stats">
              <span>
                <b>{r.toc.filter((t) => t.lv === 1).length}</b> sections
              </span>
              <span>
                <b>{r.checks.length}</b> steps
              </span>
              <span>
                <b>{linked}</b> collectibles
              </span>
              <span>
                <b>{missables}</b> missables
              </span>
              {unverified ? (
                <span>
                  <b>{unverified}</b> unverified
                </span>
              ) : null}
            </div>
          </div>
          <div className="ph-acts">
            <Link className="btn" href={`/guides/${guide.id}`} target="_blank">
              Preview
            </Link>
            <Link className="btn hide-s" href={`/write?edit=${guide.id}`}>
              Full editor
            </Link>
            {status === 'draft' ? (
              <button type="button" className="btn pri" onClick={publish} disabled={busy}>
                Publish
              </button>
            ) : null}
          </div>
        </div>
      </header>

      <div className="wrap playdoc">
        <article className="doc" dangerouslySetInnerHTML={{ __html: r.html || '<p class="mute">Your guide starts here.</p>' }} />
        <div ref={endRef} className="playend" />
        {entries.length ? (
          <p className="mute small">
            {entries.length} compendium entr{entries.length === 1 ? 'y' : 'ies'} for {game.name} so far.{' '}
            <Link href={`/games/${game.id}/compendium`} target="_blank">
              Open the compendium
            </Link>
          </p>
        ) : null}
      </div>

      <div className="playdock">
        {mode && current ? (
          <form className="sheet" onSubmit={submit}>
            <div className="sheet-h">
              <b>{mode === 'paste' ? 'Paste your notes' : mode === 'map' ? `${game.name} map` : `Add ${current.label.toLowerCase()}`}</b>
              <button type="button" className="x" onClick={() => setMode(null)} aria-label="Close">
                ×
              </button>
            </div>
            {tileProg ? (
              <div className="tileprog" role="status">
                <b>{tileProg.stage}…</b> {tileProg.total > 1 ? `${tileProg.done} of ${tileProg.total} tiles` : ''}
                <div className="bar">
                  <b style={{ width: `${Math.round((tileProg.done / Math.max(1, tileProg.total)) * 100)}%` }} />
                </div>
                <span className="mute small">Keep this page open until it finishes.</span>
              </div>
            ) : null}
            {mode === 'map' ? (
              gmap ? (
                <div className="mapsheet">
                  <MapView map={gmap} pins={pins} onPlace={placeKey ? placeExisting : undefined} />
                  <div className="secpick">
                    <select value={placeKey} onChange={(e) => setPlaceKey(e.target.value)} aria-label="Entry to place">
                      <option value="">{unplaced.length ? `Place an entry (${unplaced.length} not on the map yet)…` : 'Move an entry…'}</option>
                      {(unplaced.length ? unplaced : entries).map((e) => (
                        <option key={e.key} value={e.key}>
                          {e.name}
                        </option>
                      ))}
                    </select>
                    <div className="mute small">{placeKey ? 'Now tap its spot on the map.' : `${pins.length} of ${entries.length} entries are on the map. Pinch or use + to zoom.`}</div>
                    <Link className="linkbtn" style={{ justifySelf: 'start', paddingLeft: 0 }} href={`/games/${game.id}/map`} target="_blank">
                      Open the full-screen map
                    </Link>
                    {gmap.mine ? (
                      <button type="button" className="linkbtn" style={{ justifySelf: 'start', paddingLeft: 0 }} onClick={() => mapFileRef.current?.click()} disabled={!!tileProg}>
                        {gmap.tiles ? 'Replace the map image' : 'Replace with a high-detail map (4,000 px or wider)'}
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : (
                <div className="mapempty">
                  <p>
                    <b>{game.name} has no map yet.</b> Upload one image of the whole map once: a screenshot of the in-game pause-menu map, or a big image stitched from many zoomed-in
                    screenshots. Images 4,000 px or wider are cut into zoom tiles so they stay sharp up close (best done on a computer). Then every compendium entry can be pinned on it.
                  </p>
                  <button type="button" className="btn pri" onClick={() => mapFileRef.current?.click()} disabled={!!tileProg}>
                    Upload the map image
                  </button>
                </div>
              )
            ) : mode === 'paste' ? (
              <>
                <textarea
                  ref={inputRef}
                  rows={7}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={'# Mission 3 – Name\n- Go to the docks, talk to Cal\n! MISSABLE: the gold watch, before mission 5\nC Hidden package – roof of the gas station (photo 12)\n? Shops unlock after this'}
                />
                {pastePreview ? (
                  <div className="mute small">
                    Will add {pastePreview.missions} missions, {pastePreview.steps} steps, {pastePreview.collect} collectibles, {pastePreview.warns} missables
                    {pastePreview.unv ? `, ${pastePreview.unv} unverified` : ''}.
                  </div>
                ) : (
                  <div className="mute small"># mission · - step · ! missable · C collectible · ? not sure yet</div>
                )}
              </>
            ) : mode === 'warn' || mode === 'note' ? (
              <textarea ref={inputRef} rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder={current.hint} />
            ) : (
              <input ref={inputRef} type="text" value={text} onChange={(e) => setText(e.target.value)} placeholder={current.hint} maxLength={300} enterKeyHint="send" />
            )}
            {mode === 'collect' || (mode === 'step' && toComp) ? (
              <>
                <input type="text" value={col.location} onChange={(e) => setCol({ ...col, location: e.target.value })} placeholder="Where: landmark, area, how to reach it" maxLength={200} />
                <input type="text" value={col.note} onChange={(e) => setCol({ ...col, note: e.target.value })} placeholder="Note (optional): reward, screenshot number…" maxLength={300} />
                {gmap ? (
                  <div className="spotrow">
                    <button
                      type="button"
                      className={'btn' + (spot ? '' : ' pri')}
                      onClick={() => {
                        setPickSpot(spot);
                        setPicking(true);
                      }}
                    >
                      {spot ? '📍 Placed on the map · change' : '📍 Place on map'}
                    </button>
                    {spot ? (
                      <button type="button" className="linkbtn" onClick={() => setSpot(null)}>
                        Remove
                      </button>
                    ) : null}
                  </div>
                ) : (
                  <button type="button" className="linkbtn" style={{ justifySelf: 'start', paddingLeft: 0 }} onClick={() => setMode('map')}>
                    Add a map for {game.name} to pin locations
                  </button>
                )}
              </>
            ) : null}
            {needsSection ? (
              <div className="secpick">
                <select value={col.section} onChange={(e) => setCol({ ...col, section: e.target.value })} aria-label="Compendium section">
                  <option value="">Compendium section…</option>
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                  <option value="__new">+ New section</option>
                </select>
                {col.section === '__new' ? (
                  <>
                    <input type="text" value={col.newSection} onChange={(e) => setCol({ ...col, newSection: e.target.value })} placeholder="Section name, e.g. Hidden packages" maxLength={80} list="secideas" />
                    <datalist id="secideas">
                      {SECTION_IDEAS.filter((n) => !sections.some((s) => s.name.toLowerCase() === n.toLowerCase())).map((n) => (
                        <option key={n} value={n} />
                      ))}
                    </datalist>
                  </>
                ) : null}
              </div>
            ) : null}
            <div className="sheet-f" hidden={mode === 'map'}>
              {mode === 'step' || mode === 'collect' ? (
                <div className="togs">
                  {mode === 'step' ? (
                    <label className="unvtog">
                      <input type="checkbox" checked={toComp} onChange={(e) => setToComp(e.target.checked)} /> Also add to compendium
                    </label>
                  ) : null}
                  <label className="unvtog">
                    <input type="checkbox" checked={unv} onChange={(e) => setUnv(e.target.checked)} /> Not sure yet
                  </label>
                </div>
              ) : (
                <span />
              )}
              <button type="submit" className="btn pri" disabled={busy || !text.trim()}>
                {busy ? 'Saving…' : mode === 'paste' ? 'Add notes' : 'Add'}
              </button>
            </div>
          </form>
        ) : null}
        <nav className="playbar" aria-label="Add to the guide">
          {MODES.map((m) => (
            <button key={m.k} type="button" className={mode === m.k ? 'on' : ''} onClick={() => open(m.k)} aria-pressed={mode === m.k}>
              <i aria-hidden="true">{m.icon}</i>
              {m.label}
            </button>
          ))}
          <button type="button" onClick={doUndo} disabled={!undo.length || busy} title={undo.length ? `Undo the last ${undo[undo.length - 1].label}` : 'Nothing to undo'}>
            <i aria-hidden="true">↶</i>
            Undo
          </button>
        </nav>
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => onPhotos(e.target.files)} />
        <input ref={mapFileRef} type="file" accept="image/*" hidden onChange={(e) => onMapFile(e.target.files)} />
      </div>
      {picking && gmap ? (
        <div className="mappick" role="dialog" aria-label="Place on the map">
          <div className="mappick-h">
            <b>{pickSpot ? 'Placed. Tap again to move it.' : `Tap where ${text.trim() || 'it'} is`}</b>
            <button type="button" className="x" onClick={() => setPicking(false)} aria-label="Cancel">
              ×
            </button>
          </div>
          <MapView map={gmap} pins={pins} onPlace={(x, y) => setPickSpot({ x, y })} placed={pickSpot} />
          <div className="mappick-f">
            <button type="button" className="btn" onClick={() => setPicking(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn pri"
              disabled={!pickSpot}
              onClick={() => {
                setSpot(pickSpot);
                setPicking(false);
              }}
            >
              Use this spot
            </button>
          </div>
        </div>
      ) : null}
      <div className={'toast' + (toastMsg ? ' show' : '')} role="status" aria-live="polite">
        {toastMsg}
      </div>
    </div>
  );
}
