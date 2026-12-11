'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ImportGuide from '@/components/ImportGuide';
import { uniqueId, uploadImage } from '@/lib/upload';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useRouter } from 'next/navigation';
import { COMP_COLORS, pinCat, pinCats, render, TYPES } from '@/lib/format';
import GuideSetup from '@/components/GuideSetup';
import StartGuide, { starter } from '@/components/StartGuide';
import BlockEditor from '@/components/BlockEditor';
import type { GuideSetup as Setup } from '@/lib/setup';
import { mountMap } from '@/lib/map-dom';
import { mountSplits } from '@/lib/splits-dom';
import { lssToSplits } from '@/lib/livesplit';
import { saveGuide } from './actions';
import { deleteGuide } from '../play/actions';
import GamePicker, { type PickGame } from '@/components/GamePicker';
import { mediaUrl } from '@/lib/media';
import GuideReview from '@/app/play/[id]/GuideReview';
import type { EntryInfo, GuideDoc, GuideType, MapSpec, Pin } from '@/lib/types';

export type Draft = { game: string; newGame: string; newGameCover?: string; newGameYear?: number; type: string; title: string; summary: string; body: string; pins: Pin[]; images: Record<string, string>; map: MapSpec | null; setup?: Setup };

const TPL: Record<GuideType, string> = {
  complete: `# Before you start
What this guide covers: total collectibles, trophies or achievements, and anything missable.
:::warn Missable
Name the item and the exact moment it becomes impossible to get.
:::
# Chapter 1: Area name
Describe the route through the area.
- [ ] First collectible, and where exactly it is
## Boss: Name
Phases, attack tells, recommended level or gear.
- [ ] Defeat the boss
# After the credits
Post-game clean-up.`,
  story: `# Before you start
How long the game is and which choices matter.
# Chapter 1: Name
What to do, in order. Keep reveals inside spoiler blocks.
:::spoiler What happens next
Story detail goes here.
:::`,
  lore: `# How to read this guide
Label every claim so readers know what the game says and what is speculation.
# Topic
:::canon Source: item, character or location
Quote or paraphrase exactly what the game states.
:::
:::inferred
A conclusion that joins two canon facts. Name both.
:::
:::theory
Speculation, with evidence for and against.
:::`,
  speedrun: `# Category and rules
:::run Any%
Category: Any%
Platform: PS5
Version: 1.00
Timing: Starts on gaining control, ends on the last input
PB: 1:23:45.67 | https://www.youtube.com/watch?v=…
Leaderboard: https://www.speedrun.com/…
:::
Rules, setup and settings to change before you start.
:::splits Any%
First segment | 1:00.00
Second segment | 2:30.00
Final segment | 4:10.00
:::
# First segment
Name each section like a split: the guide scrolls to it when you split.
- [ ] Route step
:::trick Trick name
Difficulty: hard
Video: https://www.youtube.com/watch?v=…
Backup: The slower, safe way if you miss it.
Inputs and the setup for the trick.
:::
# Second segment
- [ ] Route step
# Final segment
- [ ] Route step`,
  collect: `# Overview
How many there are and which ones are missable.
# Area name
- [ ] Collectible 1: exact location
- [ ] Collectible 2: exact location`,
  boss: `# Boss name
Recommended level, gear and weak points.
## Phase 1
Attack tells and how to punish them.
## Phase 2
What changes.`,
};

const DRAFT_KEY = 'wm:draft:new';
export default function Editor({
  games,
  userId,
  paid = false,
  initial,
  mode,
  editId,
  forkTitle,
  gameParam,
}: {
  games: PickGame[];
  userId: string;
  /** a paying member: can use the AI review */
  paid?: boolean;
  initial: Draft | null;
  mode: 'new' | 'edit' | 'fork';
  editId?: string;
  forkTitle?: string;
  gameParam?: string;
}) {
  const router = useRouter();
  const blank = (): Draft => ({ game: gameParam && games.some((g) => g.id === gameParam) ? gameParam : '', newGame: '', type: 'complete', title: '', summary: '', body: '', pins: [], images: {}, map: null, setup: {} });
  const [d, setD] = useState<Draft>(() => initial || blank());
  const chosen = games.find((g) => g.id === d.game);
  const [tab, setTab] = useState<'write' | 'map' | 'preview'>('write');
  const [status, setStatus] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const [pending, setPending] = useState<(Partial<Pin> & { x: number; y: number; edit?: boolean }) | null>(null);
  const [picker, setPicker] = useState(false);
  // a brand-new guide starts with three questions (StartGuide), not a template
  const [starting, setStarting] = useState(mode === 'new' && !initial);
  const [gamePick, setGamePick] = useState(false); // the game chooser; it also opens on its own while no game is chosen
  const [gameEntries, setEntries] = useState<Record<string, EntryInfo>>({});
  const entries = useMemo(() => (d.game === '__new' ? {} : gameEntries), [d.game, gameEntries]);
  const [sure, setSure] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [more, setMore] = useState(false);
  const [markPick, setMarkPick] = useState(false);
  // Blocks (no codes to learn) or the plain text underneath; the writer's choice is remembered
  const [view, setView] = useState<'blocks' | 'text'>('blocks');
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only preference
      if (localStorage.getItem('wm:edview') === 'text') setView('text');
    } catch {}
  }, []);
  const pickView = (v: 'blocks' | 'text') => {
    setView(v);
    try {
      localStorage.setItem('wm:edview', v);
    } catch {}
  };
  const blkImg = useRef<HTMLInputElement>(null);
  const blkResolve = useRef<((k: string | null) => void) | null>(null);
  const ta = useRef<HTMLTextAreaElement>(null);
  const caret = useRef<[number, number] | null>(null);
  const prevRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const imgIn = useRef<HTMLInputElement>(null);
  const mapIn = useRef<HTMLInputElement>(null);
  const lssIn = useRef<HTMLInputElement>(null);

  const toast = useCallback((m: string) => {
    setToastMsg(m);
    setTimeout(() => setToastMsg(''), 2600);
  }, []);

  // restore an unsent new guide
  useEffect(() => {
    if (mode !== 'new') return;
    try {
      const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
      // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage, read after hydration
      if (saved?.body) setStarting(false);
      if (saved?.body) setD({ ...saved, game: gameParam && games.some((g) => g.id === gameParam) && !saved.title ? gameParam : saved.game });
    } catch {}
  }, [mode, gameParam, games]);

  // autosave
  useEffect(() => {
    if (mode !== 'new') return;
    const t = setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
        const n = new Date();
        setStatus(`Draft saved on this device ${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`);
      } catch {
        setStatus('Draft too large to autosave on this device');
      }
    }, 500);
    return () => clearTimeout(t);
  }, [d, mode]);

  // compendium entries of the chosen game, for the picker and the preview
  useEffect(() => {
    if (d.game === '__new' || !d.game) return;
    let off = false;
    const sb = supabaseBrowser();
    Promise.all([sb.from('compendium_sections').select('id,name').eq('game_id', d.game).order('position'), sb.from('compendium_entries').select('id,key,name,category,location,note,section_id').eq('game_id', d.game)]).then(([s, e]) => {
      if (off) return;
      const secs = new Map<string, { name: string; color: string }>((s.data || []).map((x: { id: string; name: string }, i: number) => [x.id, { name: x.name, color: COMP_COLORS[i % COMP_COLORS.length] }]));
      const m: Record<string, EntryInfo> = {};
      for (const x of e.data || []) {
        const sec = secs.get(x.section_id);
        if (sec) m[x.key] = { id: x.id, key: x.key, name: x.name, category: x.category, location: x.location, note: x.note, sectionId: x.section_id, sectionName: sec.name, color: sec.color };
      }
      setEntries(m);
    });
    return () => {
      off = true;
    };
  }, [d.game]);

  const doc: GuideDoc = useMemo(() => ({ id: 'draft', game_id: d.game, title: d.title || 'Untitled guide', body: d.body, pins: d.pins, images: d.images, map: d.map, setup: d.setup }), [d]);
  const preview = useMemo(() => render(doc, entries), [doc, entries]);

  useEffect(() => {
    const el = prevRef.current;
    if (!el) return;
    const apis = [...el.querySelectorAll<HTMLElement>('.splits')].map((s) => mountSplits(s, preview.splits[+s.dataset.s!], 'preview:' + s.dataset.s, toast, () => {}));
    const onClick = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('.pinchip')) {
        e.preventDefault();
        setTab('map');
      } else if (t.closest('.sp')) t.closest('.sp')!.classList.toggle('on');
    };
    el.addEventListener('click', onClick);
    return () => {
      apis.forEach((a) => a.destroy());
      el.removeEventListener('click', onClick);
    };
  }, [preview, toast, tab]);

  // map editing
  useEffect(() => {
    if (tab !== 'map' || !d.map || !mapRef.current) return;
    const api = mountMap(mapRef.current, d, {
      filters: false,
      info: false,
      onPlace: (x, y) => setPending({ x, y }),
      onSelect: (p) => p && setPending({ ...p, edit: true }),
    });
    return () => api.destroy();
  }, [tab, d]);

  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }));

  function ins(before: string, ph = '', after = '', line = false) {
    const el = ta.current!;
    if (document.activeElement !== el && caret.current) el.setSelectionRange(caret.current[0], caret.current[1]);
    const s = el.selectionStart,
      e = el.selectionEnd,
      v = el.value;
    let pre = before;
    if (line && s > 0 && v[s - 1] !== '\n') pre = '\n' + before;
    if (!line && /^@(pin|entry)/.test(before) && s > 0 && !/\s/.test(v[s - 1])) pre = ' ' + before;
    const sel = v.slice(s, e) || ph;
    const nv = v.slice(0, s) + pre + sel + after + v.slice(e);
    set({ body: nv });
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(s + pre.length, s + pre.length + sel.length);
      caret.current = [s + pre.length, s + pre.length + sel.length];
    });
  }

  const upload = (file: File, max: number) => uploadImage(userId, file, max);

  async function addImages(files: File[]) {
    for (const f of files) {
      if (!f.type.startsWith('image/')) continue;
      try {
        toast('Uploading image…');
        const { path } = await upload(f, 1600);
        const key = 'i' + uniqueId();
        setD((x) => ({ ...x, images: { ...x.images, [key]: path } }));
        const cap = f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').replace(/[\][()]/g, '');
        ins(`![${cap || 'Screenshot'}](img:${key})\n`, '', '', true);
        toast('Image added');
      } catch (e) {
        toast((e as Error).message);
      }
    }
  }

  /** for the block view: pick one picture, upload it, return its key */
  function pickBlockImage(): Promise<string | null> {
    return new Promise((res) => {
      blkResolve.current = res;
      blkImg.current?.click();
    });
  }
  async function uploadBlockImage(f: File | undefined) {
    const res = blkResolve.current;
    blkResolve.current = null;
    if (!f || !f.type.startsWith('image/')) return res?.(null);
    try {
      toast('Uploading picture…');
      const { path } = await upload(f, 1600);
      const key = 'i' + uniqueId();
      setD((x) => ({ ...x, images: { ...x.images, [key]: path } }));
      toast('Picture added');
      res?.(key);
    } catch (e) {
      toast((e as Error).message);
      res?.(null);
    }
  }

  async function uploadMap(f: File) {
    try {
      toast('Uploading map…');
      const { path, w, h } = await upload(f, 2400);
      set({ map: { kind: 'image', src: path, height: Math.round((1000 * h) / w) } });
      toast('Map added: click it to place pins');
    } catch (e) {
      toast((e as Error).message);
    }
  }

  function savePin(label: string, cat: string, note: string) {
    if (!pending) return;
    if (!label.trim()) return toast('Give the pin a label');
    if (pending.edit) {
      set({ pins: d.pins.map((p) => (p.id === pending.id ? { ...p, label, cat, note } : p)) });
      setPending(null);
      return;
    }
    let n = 1;
    while (d.pins.some((p) => p.id === 'p' + n)) n++;
    const id = 'p' + n;
    set({ pins: [...d.pins, { id, x: +pending.x.toFixed(4), y: +pending.y.toFixed(4), cat, label, note }] });
    setPending(null);
    setTab('write');
    setTimeout(() => ins(`@pin(${id})`), 50);
    toast('Pin added and linked at the cursor');
  }

  async function publish() {
    setErr('');
    setBusy(true);
    const res = await saveGuide({ ...d, editId });
    setBusy(false);
    if (res.error) return setErr(res.error);
    if (mode === 'new')
      try {
        localStorage.removeItem(DRAFT_KEY);
      } catch {}
    router.push(`/guides/${res.id}${mode === 'edit' ? '' : '?published=1'}`);
    router.refresh();
  }

  // the same delete as in Play mode, so authors who write here can find it
  async function remove() {
    if (!editId) return;
    if (!confirm(`Delete “${d.title || 'this guide'}” for good?\n\nReaders will lose it, with their ticks and comments. This cannot be undone.\nCompendium entries you added stay in the compendium.`)) return;
    setErr('');
    setBusy(true);
    const res = await deleteGuide(editId);
    if (res.error) {
      setBusy(false);
      return setErr(res.error);
    }
    router.replace(`/games/${res.gameId || d.game}`);
    router.refresh();
  }

  type Tool = 'Section' | 'Sub-heading' | 'Checklist' | 'Bold' | 'Tip' | 'Spoiler' | 'Inline spoiler' | 'Image' | 'Missable' | 'Key box' | 'Canon' | 'Theory' | 'Splits' | 'Run card' | 'Trick' | 'LiveSplit file' | 'Map pin' | 'Compendium link' | 'Link';
  // the everyday tools, then the ones that fit this guide type; speedrun and 100% tools never mix
  const CORE: Tool[] = ['Section', 'Checklist', 'Tip', 'Spoiler', 'Image'];
  const BY_TYPE: Record<string, Tool[]> = {
    speedrun: ['Run card', 'Splits', 'Trick', 'LiveSplit file'],
    lore: ['Canon', 'Theory'],
    complete: ['Missable', 'Map pin', 'Compendium link'],
    collect: ['Missable', 'Map pin', 'Compendium link'],
    story: ['Missable', 'Map pin'],
    boss: ['Map pin', 'Compendium link'],
  };
  const typeTools = BY_TYPE[d.type] || BY_TYPE.complete;
  const MORE: Tool[] = ['Sub-heading', 'Bold', 'Inline spoiler', 'Link', 'Key box', ...(d.type === 'speedrun' ? (['Map pin'] as Tool[]) : d.type === 'lore' ? (['Map pin', 'Compendium link'] as Tool[]) : d.type === 'story' ? (['Compendium link'] as Tool[]) : [])];
  const markers = d.setup?.markers || [];
  function tool(k: Tool) {
    if (k === 'Section') ins('# ', d.setup?.part ? `${d.setup.part} name` : 'Section title', '', true);
    else if (k === 'Sub-heading') ins('## ', 'Sub-section', '', true);
    else if (k === 'Bold') ins('**', 'bold text', '**');
    else if (k === 'Checklist') ins('- [ ] ', 'What to do, and exactly where', '', true);
    else if (k === 'Spoiler') ins(':::spoiler What it hides\n', 'Hidden text', '\n:::\n', true);
    else if (k === 'Inline spoiler') ins('||', 'secret', '||');
    else if (k === 'Tip') ins('> ', 'Helpful tip', '', true);
    else if (k === 'Missable') ins(':::warn Missable\n', 'What is lost and when', '\n:::\n', true);
    else if (k === 'Key box') ins(':::key\n', markers.length ? markers.map((m) => `${m.mark} ${m.text}`).join('\n') : '⭐ What this emoji means', '\n:::\n', true);
    else if (k === 'Canon') ins(':::canon Source\n', 'What the game states', '\n:::\n', true);
    else if (k === 'Theory') ins(':::theory\n', 'Speculation, with evidence', '\n:::\n', true);
    else if (k === 'Splits') ins(':::splits Category name\n', 'Segment one | 1:00.00\nSegment two | 2:30.00', '\n:::\n', true);
    else if (k === 'Run card') ins(':::run Any%\n', 'Category: Any%\nPlatform: \nVersion: \nTiming: RTA\nPB: 1:23:45.67 | https://video link\nLeaderboard: https://www.speedrun.com/…', '\n:::\n', true);
    else if (k === 'Trick') ins(':::trick Trick name\n', 'Difficulty: medium\nVideo: https://video link\nBackup: The safe way if you miss it\nHow to do it.', '\n:::\n', true);
    else if (k === 'Link') ins('[', 'link text', '](https://)');
    else if (k === 'LiveSplit file') lssIn.current?.click();
    else if (k === 'Image') imgIn.current?.click();
    else if (k === 'Map pin') setTab('map');
    else setPicker((p) => !p);
  }
  const groups = useMemo(() => {
    const g = new Map<string, EntryInfo[]>();
    Object.values(entries).forEach((e) => g.set(e.sectionName, [...(g.get(e.sectionName) || []), e]));
    return [...g.entries()];
  }, [entries]);

  return (
    <>
      <div className="wrap" style={{ maxWidth: 1440, paddingInline: 'max(3vw,16px)' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'end', gap: 12, paddingTop: 24 }}>
          <div>
            <h1 style={{ fontSize: 'clamp(30px,3.6vw,42px)' }}>{mode === 'edit' ? 'Edit your guide' : 'Write a guide'}</h1>
            <p className="mute" style={{ margin: '6px 0 0' }}>
              {mode === 'fork' ? `Editing a copy of “${forkTitle}”. Publishing creates your own version.` : mode === 'edit' ? 'Changes go live when you save; the version number goes up.' : 'Your guide, your way: add steps, tips, spoilers and screenshots as you go.'}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {mode === 'new' ? (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  if (!sure) {
                    setSure(true);
                    setTimeout(() => setSure(false), 3000);
                    return;
                  }
                  setD(blank());
                  setStarting(true);
                  setSure(false);
                }}
              >
                {sure ? 'Tap again to discard' : 'Start over'}
              </button>
            ) : null}
            <button type="button" className="btn" onClick={() => setSetupOpen(true)} title="Your own section name, emoji markers, tags, pin types and reader tools">
              ⚙ Guide setup
            </button>
            <button type="button" className="btn" onClick={() => setReviewing(true)} title="An AI editor reads your guide and says where it could improve">
              ✨ Review my guide{paid ? '' : ' 🔒'}
            </button>
            {mode === 'edit' && editId ? (
              <button type="button" className="btn danger-t" onClick={remove} disabled={busy}>
                🗑 Delete guide
              </button>
            ) : null}
            <button type="button" className="btn pri" onClick={publish} disabled={busy}>
              {busy ? 'Saving…' : mode === 'edit' ? 'Save changes' : 'Publish guide'}
            </button>
          </div>
        </div>
        {err ? (
          <p className="danger" role="alert" style={{ fontWeight: 700 }}>
            {err}
          </p>
        ) : null}
        <div className="ehead">
          <div>
            <label htmlFor="e-game">Game</label>
            <button type="button" id="e-game" className={d.game ? 'gamefield' : 'gamefield empty'} onClick={() => setGamePick(true)}>
              {/* eslint-disable-next-line @next/next/no-img-element -- small cover thumbnail */}
              {chosen?.cover_url ? <img src={mediaUrl(chosen.cover_url)} alt="" /> : d.game === '__new' && d.newGameCover ? <img src={d.newGameCover} alt="" referrerPolicy="no-referrer" /> : null}
              <span>{chosen ? chosen.name : d.game === '__new' ? 'New game' : 'Choose a game…'}</span>
              <small>Change</small>
            </button>
            {d.game === '__new' ? <input type="text" id="e-newgame" placeholder="Game name" style={{ marginTop: 8 }} value={d.newGame} onChange={(e) => set({ newGame: e.target.value })} /> : null}
            {gamePick || !d.game ? (
              <GamePicker
                games={games}
                onPick={(id) => {
                  set({ game: id });
                  setGamePick(false);
                }}
                onNew={(name, from) => {
                  set({ game: '__new', newGame: name, newGameCover: from?.cover, newGameYear: from?.year });
                  setGamePick(false);
                }}
                onClose={d.game ? () => setGamePick(false) : mode === 'new' ? () => router.back() : undefined}
              />
            ) : null}
          </div>
          <div>
            <label htmlFor="e-type">Guide type</label>
            <select
              id="e-type"
              value={d.type}
              onChange={(e) => {
                const t = e.target.value as GuideType;
                const b = d.body.trim();
                const pristine = !b || b === TPL[d.type as GuideType]?.trim() || b === starter(d.type as GuideType, d.setup?.part || '').trim();
                set({ type: t, ...(pristine ? { body: starter(t, d.setup?.part || '') } : {}) });
              }}
            >
              {/* collectibles live in each game's compendium: the type stays only for guides that already use it */}
              {Object.entries(TYPES)
                .filter(([k]) => k !== 'collect' || d.type === 'collect')
                .map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
            </select>
          </div>
          <div className="tt">
            <label htmlFor="e-title">Title</label>
            <input type="text" id="e-title" maxLength={140} placeholder="For example: All collectibles in one route" value={d.title} onChange={(e) => set({ title: e.target.value })} />
          </div>
          <div className="tt" style={{ gridColumn: '1/-1' }}>
            <label htmlFor="e-sum">Summary (shown in lists)</label>
            <input type="text" id="e-sum" maxLength={400} placeholder="One or two sentences on what this guide covers" value={d.summary} onChange={(e) => set({ summary: e.target.value })} />
          </div>
        </div>
      </div>

      <div className="ed" data-tab={tab}>
        <div>
          <div className="tabs" role="tablist">
            {(['write', 'map', 'preview'] as const).map((t) => (
              <button key={t} type="button" className={`${tab === t ? 'on' : ''} ${t === 'preview' ? 'tab-prev' : ''}`} onClick={() => setTab(t)}>
                {t === 'write' ? 'Write' : t === 'map' ? `Map and pins${d.pins.length ? ` (${d.pins.length})` : ''}` : 'Preview'}
              </button>
            ))}
          </div>
          <div className="pane p-write">
            <div className="edview" role="group" aria-label="How to write">
              <button type="button" aria-pressed={view === 'blocks'} onClick={() => pickView('blocks')}>
                Simple
              </button>
              <button type="button" aria-pressed={view === 'text'} onClick={() => pickView('text')} title="The plain text underneath, with formatting codes">
                Text
              </button>
            </div>
            {view === 'blocks' ? (
              <>
                <BlockEditor body={d.body} onChange={(body) => set({ body })} type={d.type} part={d.setup?.part || ''} images={d.images} pickImage={pickBlockImage} />
                <div className="edimport">
                  <ImportGuide hasText={!!d.body.trim() && !Object.values(TPL).includes(d.body)} onImport={(r) => set({ body: r.body, ...(r.title && !d.title.trim() ? { title: r.title } : {}) })} />
                  <span className="mute small">Already wrote this guide somewhere else? Bring it in.</span>
                </div>
                <p className="mute small" style={{ margin: '6px 0 0' }}>
                  Map pins and compendium links are in the Text view for now.
                </p>
              </>
            ) : null}
            <input type="file" ref={blkImg} accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => {
              uploadBlockImage(e.target.files?.[0]);
              e.target.value = '';
            }} />
            <div className="ed-text" hidden={view !== 'text'}>
            <div className="tbar">
              {[...CORE, ...typeTools].map((l) => (
                <button key={l} type="button" onClick={() => tool(l)} className={typeTools.includes(l) ? 'tt-type' : ''}>
                  {l}
                </button>
              ))}
              <button type="button" className="tt-mark" aria-expanded={markPick} onClick={() => (markers.length ? setMarkPick(!markPick) : setSetupOpen(true))} title="Your own emoji markers, from Guide setup">
                {markers.length ? markers.slice(0, 3).map((m) => m.mark).join('') : '⭐'} Marker
              </button>
              <button type="button" className="tt-more" aria-expanded={more} onClick={() => setMore(!more)}>
                {more ? 'Less' : 'More'} <span aria-hidden="true">{more ? '▴' : '▾'}</span>
              </button>
              {(more ? MORE : []).map((l) => (
                <button key={l} type="button" onClick={() => tool(l)}>
                  {l}
                </button>
              ))}
            </div>
            {markPick && markers.length ? (
              <div className="epick">
                <div>
                  <b>Add a marker</b> <span className="mute">at the cursor. Put it at the end of a step.</span>{' '}
                  <button type="button" className="linkbtn" style={{ minHeight: 0, padding: 0 }} onClick={() => setSetupOpen(true)}>
                    Edit markers
                  </button>
                </div>
                <div className="chips">
                  {markers.map((m) => (
                    <button
                      key={m.mark}
                      type="button"
                      className="chip"
                      onClick={() => {
                        const el = ta.current;
                        const pos = el && document.activeElement !== el && caret.current ? caret.current[0] : el?.selectionStart ?? 0;
                        ins(pos > 0 && !/\s/.test(d.body[pos - 1] || '') ? ' ' + m.mark : m.mark);
                        setMarkPick(false);
                      }}
                    >
                      {m.mark} {m.text}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            {picker ? (
              <div className="epick">
                {groups.length ? (
                  <>
                    <div>
                      <b>Link a compendium entry.</b> <span className="mute">Put it on a checklist step: ticking the step logs the entry.</span>
                    </div>
                    {groups.map(([name, list]) => (
                      <div key={name}>
                        <small>{name}</small>
                        <div className="chips">
                          {list.map((e) => (
                            <button
                              key={e.key}
                              type="button"
                              className="chip"
                              onClick={() => {
                                ins(`@entry(${e.key})`);
                                setPicker(false);
                              }}
                            >
                              {e.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </>
                ) : (
                  <span>
                    This game has no compendium yet. {d.game !== '__new' ? <a href={`/games/${d.game}/compendium`}>Create one</a> : 'Publish the guide first, then create one'}; your draft is saved.
                  </span>
                )}
              </div>
            ) : null}
            <div className="edimport">
              <ImportGuide hasText={!!d.body.trim() && !Object.values(TPL).includes(d.body)} onImport={(r) => set({ body: r.body, ...(r.title && !d.title.trim() ? { title: r.title } : {}) })} />
              <span className="mute small">Already wrote this guide somewhere else? Bring it in.</span>
            </div>
            <textarea
              id="body"
              ref={ta}
              spellCheck
              aria-label="Guide text"
              value={d.body}
              onChange={(e) => set({ body: e.target.value })}
              onSelect={(e) => (caret.current = [e.currentTarget.selectionStart, e.currentTarget.selectionEnd])}
              onDragOver={(e) => {
                e.preventDefault();
                e.currentTarget.classList.add('drag');
              }}
              onDragLeave={(e) => e.currentTarget.classList.remove('drag')}
              onDrop={(e) => {
                e.currentTarget.classList.remove('drag');
                const f = [...(e.dataTransfer?.files || [])];
                if (f.length) {
                  e.preventDefault();
                  addImages(f);
                }
              }}
              onPaste={(e) => {
                const f = [...(e.clipboardData?.files || [])];
                if (f.length) {
                  e.preventDefault();
                  addImages(f);
                }
              }}
            />
            <input
              type="file"
              ref={lssIn}
              accept=".lss,application/xml,text/xml"
              hidden
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                if (file.size > 5_000_000) return toast('That file is too big for a LiveSplit file');
                const got = lssToSplits(await file.text());
                if (!got) return toast('Could not read that file. Pick a LiveSplit .lss file.');
                ins(got.block + '\n', '', '', true);
                toast(`Added ${got.count} splits from LiveSplit`);
              }}
            />
            <input
              type="file"
              ref={imgIn}
              accept="image/png,image/jpeg,image/webp,image/gif"
              multiple
              hidden
              onChange={(e) => {
                addImages([...(e.target.files || [])]);
                e.target.value = '';
              }}
            />
            <div className="estat">
              <span>Drop or paste screenshots into the text. They are resized and uploaded.</span>
              <span>{status}</span>
            </div>
            <details className="help">
              <summary>Formatting reference</summary>
              <div className="scroll">
                <table>
                  <tbody>
                    {[
                      ['# Section name', 'Section, listed in the contents with its own progress'],
                      ['## Sub-section', 'Sub-section'],
                      ['- [ ] Item to collect', 'Checklist step readers can tick'],
                      ['**bold**  *italic*', 'Emphasis'],
                      ['||hidden words||', 'Inline spoiler'],
                      [':::spoiler Title\ntext\n:::', 'Spoiler block'],
                      ['> text', 'Tip'],
                      [':::warn Missable\ntext\n:::', 'Missable warning', 'nrun'],
                      [':::key\n⭐ Hard to find\n🔥 Worth doing early\n:::', 'Key: your own emoji markers and what they mean. Put them on steps; readers can filter by each one'],
                      [':::canon Source\ntext\n:::', 'Canon, inferred or theory label for lore', 'lore'],
                      [':::splits Title\nSegment | 1:23.45\n:::', 'Speedrun splits with a live timer (times are cumulative). Name your # sections like the segments and the guide follows the run.', 'run'],
                      [':::run Any%\nCategory: Any%\nPlatform: PC\nPB: 1:23:45.67 | video link\nLeaderboard: link\n:::', 'Run card: category, platform, version, timing, your PB and the leaderboard', 'run'],
                      [':::trick Name\nDifficulty: hard\nVideo: link\nBackup: safe way\nHow to do it\n:::', 'A trick: difficulty (easy, medium, hard, frame), video and backup. Listed under ⚡ Tricks', 'run'],
                      ['@pin(p1)', 'Link to a map pin'],
                      ['@entry(item-key)', 'Link a compendium entry; ticking the step logs it', 'nrun'],
                      ['[text](https://…)', 'Link'],
                    ].filter((row) => !row[2] || (row[2] === 'run' ? d.type === 'speedrun' : row[2] === 'nrun' ? d.type !== 'speedrun' : d.type === row[2])).map(([a, b]) => (
                      <tr key={a}>
                        <td>{a}</td>
                        <td>{b}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
            </div>
          </div>

          <div className="pane p-map medit">
            {!d.map ? (
              <div className="edrop">
                <b>Add a map to place pins on</b>
                <span className="mute">Upload a screenshot of the in-game map, a drawn map, or any image. Readers can pan, zoom and tick pins.</span>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                  <button type="button" className="btn pri" onClick={() => mapIn.current?.click()}>
                    Upload map image
                  </button>
                  <button type="button" className="btn" onClick={() => set({ map: { kind: 'builtin', name: 'hollowmere', height: 640 } })}>
                    Use the Hollowmere sample map
                  </button>
                </div>
              </div>
            ) : (
              <>
                <p className="mute" style={{ margin: '0 0 10px' }}>
                  Click or tap the map to drop a pin. Click a pin to edit it. Drag to pan, scroll or pinch to zoom.
                </p>
                <div ref={mapRef} style={{ display: 'flex' }} />
                {pending ? <PinForm key={`${pending.x}-${pending.y}-${pending.id || ''}`} pending={pending} cats={pinCats(d)} onSave={savePin} onCancel={() => setPending(null)} /> : null}
                <ul className="plist">
                  {d.pins.map((p) => (
                    <li key={p.id}>
                      <i className="badge" style={{ ['--c' as string]: pinCat(d, p.cat).c }}>
                        {pinCat(d, p.cat).label}
                      </i>
                      <span>
                        {p.label} <small className="mute">@pin({p.id})</small>
                      </span>
                      <button
                        type="button"
                        className="btn sm"
                        onClick={() => {
                          setTab('write');
                          setTimeout(() => ins(`@pin(${p.id})`), 50);
                        }}
                      >
                        Insert link
                      </button>
                      <button type="button" className="btn sm" onClick={() => set({ pins: d.pins.filter((x) => x.id !== p.id) })}>
                        Delete
                      </button>
                    </li>
                  ))}
                </ul>
                <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                  <button type="button" className="btn sm" onClick={() => mapIn.current?.click()}>
                    Replace map image
                  </button>
                  <button type="button" className="btn sm" onClick={() => set({ map: null, pins: [] })}>
                    Remove map and pins
                  </button>
                </div>
              </>
            )}
            <input
              type="file"
              ref={mapIn}
              accept="image/png,image/jpeg,image/webp"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) uploadMap(f);
                e.target.value = '';
              }}
            />
          </div>
        </div>
        <div className="pane p-prev">
          <div className="prevbox">
            <span className="badge" style={{ ['--c' as string]: TYPES[d.type as GuideType]?.c }}>
              {TYPES[d.type as GuideType]?.label}
            </span>
            <h1>{d.title || 'Untitled guide'}</h1>
            <p className="mute" style={{ margin: '0 0 6px', fontSize: 14.5 }}>
              Preview · {preview.checks.length} checks · {d.pins.length} pins
            </p>
            <article className="doc" ref={prevRef} dangerouslySetInnerHTML={{ __html: preview.html || '<p class="mute">Start writing on the left.</p>' }} />
          </div>
        </div>
      </div>
      {starting && d.game && !gamePick ? (
        <StartGuide
          gameName={chosen?.name || d.newGame || 'your game'}
          onChangeGame={() => setGamePick(true)}
          onClose={() => {
            setStarting(false);
            if (!d.body.trim()) set({ body: starter(d.type as GuideType, d.setup?.part || '') });
          }}
          onDone={({ type, part, title }) => {
            set({ type, title, setup: { ...(d.setup || {}), ...(part ? { part } : {}) }, body: starter(type, part) });
            setStarting(false);
          }}
        />
      ) : null}
      {setupOpen ? (
        <GuideSetup
          initial={d.setup}
          isRun={d.type === 'speedrun'}
          onSave={(s) => {
            set({ setup: s });
            toast(mode === 'new' ? 'Setup saved with your draft' : 'Setup changed. Save changes to keep it.');
          }}
          onClose={() => setSetupOpen(false)}
        />
      ) : null}
      {reviewing ? (
        <GuideReview
          guideId={mode === 'edit' ? editId : undefined}
          paid={paid}
          draft={{ title: d.title, type: d.type, gameId: d.game }}
          body={d.body}
          onSaveBody={async (next) => {
            set({ body: next });
            toast(mode === 'edit' ? 'Fixed. Save changes to keep it.' : 'Fixed.');
            return true;
          }}
          onOpenLine={(line) => {
            setReviewing(false);
            setTab('write');
            setTimeout(() => {
              const el = ta.current;
              if (!el) return;
              const at = d.body.split('\n').slice(0, line).join('\n').length + (line ? 1 : 0);
              el.focus();
              el.setSelectionRange(at, at + (d.body.split('\n')[line] || '').length);
            }, 60);
          }}
          onClose={() => setReviewing(false)}
        />
      ) : null}
      <div className={`toast ${toastMsg ? 'show' : ''}`} role="status" aria-live="polite">
        {toastMsg}
      </div>
    </>
  );
}

function PinForm({ pending, cats, onSave, onCancel }: { pending: Partial<Pin> & { edit?: boolean }; cats: Record<string, { label: string; c: string }>; onSave: (label: string, cat: string, note: string) => void; onCancel: () => void }) {
  const [label, setLabel] = useState(pending.label || '');
  const [cat, setCat] = useState(pending.cat && cats[pending.cat] ? pending.cat : cats.collect ? 'collect' : Object.keys(cats)[0]);
  const [note, setNote] = useState(pending.note || '');
  return (
    <div className="pform">
      <div className="field">
        <label htmlFor="pl">Pin label</label>
        <input type="text" id="pl" autoFocus maxLength={80} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="For example: Chest 4" />
      </div>
      <div className="field">
        <label htmlFor="pc">Category</label>
        <select id="pc" value={cat} onChange={(e) => setCat(e.target.value)}>
          {Object.entries(cats).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </select>
      </div>
      <div className="field full">
        <label htmlFor="pn">Note for readers (optional)</label>
        <input type="text" id="pn" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="How to reach it" />
      </div>
      <div className="acts">
        <button type="button" className="btn pri" onClick={() => onSave(label.trim(), cat, note.trim())}>
          {pending.edit ? 'Save pin' : 'Add pin and link it in the text'}
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
