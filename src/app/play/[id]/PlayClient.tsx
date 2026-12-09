'use client';
/* eslint-disable @next/next/no-img-element -- pictures are user uploads served straight from Supabase storage */
// Play mode: write a guide while playing. Every tap appends to a private draft and saves at once.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Cover } from '@/components/bits';
import { COMP_COLORS, render } from '@/lib/format';
import { parseNotes } from '@/lib/shorthand';
import { uniqueId, uploadImage } from '@/lib/upload';
import { tileAndUpload } from '@/lib/tiler';
import type { EntryInfo, Game, Pin } from '@/lib/types';
import MapView, { type GameMap } from '@/components/MapView';
import EntryEditor, { type EditEntry } from '@/components/EntryEditor';
import { cleanTags, fromEditable, moveBlock, replaceLines, splitBlocks, toEditable, type Editable } from '@/lib/blocks';
import { useKeyboard } from '@/lib/useKeyboard';
import { mediaUrl } from '@/lib/media';
import { supabaseBrowser } from '@/lib/supabase/client';
import { applyCounts, nextCount, type Totals } from '@/lib/entries';
import { askTotal, bumpName, saveTotal } from '@/lib/counts';
import GuideCheck from './GuideCheck';
import GuideReview from './GuideReview';
import PlacePin, { type Spot } from '@/components/PlacePin';
import StepMap from '@/components/StepMap';
import type { MapPin } from '@/components/MapView';
import { isStepPin, newPinId, pinLabel, STEP_COLOR } from '@/lib/steppins';
import ShotInbox, { loadShots, type Shot } from './ShotInbox';
import GuideOptions from './GuideOptions';
import GuideSetup from '@/components/GuideSetup';
import { partName, partPlural, type GuideSetup as Setup } from '@/lib/setup';
import { saveSetup, addCollectible, addImage, createEntry, appendLines, editBody, pasteNotes, placeEntry, publishDraft, unpublishGuide, deleteGuide, renameDraft, setGameMap, undoLast, type InsertAt, type NewEntry, type PlayResult } from '../actions';

type Mode = 'mission' | 'step' | 'collect' | 'warn' | 'tip' | 'note' | 'photo' | 'paste' | 'map';
type Undo = { text: string; keys?: string[]; imageKey?: string; label: string };

const MODES: { k: Mode; label: string; icon: string; hint: string }[] = [
  { k: 'step', label: 'Step', icon: '✓', hint: 'Head through the north gate and talk to the guard' },
  { k: 'collect', label: 'Compendium', icon: '◆', hint: 'Name, e.g. Hidden chest #4' },
  { k: 'mission', label: 'Mission', icon: '#', hint: 'Mission 3 – Name of the mission' },
  { k: 'warn', label: 'Missable', icon: '!', hint: 'What can be missed, and when it is lost' },
  { k: 'photo', label: 'Photo', icon: '▣', hint: '' },
  { k: 'tip', label: 'Tip', icon: '»', hint: 'A shortcut, a trick, an easier way' },
  { k: 'note', label: 'Text', icon: '¶', hint: 'Any explanation or story context' },
  { k: 'paste', label: 'Notes', icon: '⇣', hint: '' },
  { k: 'map', label: 'Map', icon: '⌖', hint: '' },
];
const KIND_LABEL: Record<string, string> = { mission: 'Mission', step: 'Step', warn: 'Missable', tip: 'Tip', photo: 'Photo', text: 'Text' };
const SECTION_IDEAS = ['Collectibles', 'Story missions', 'Side missions', 'Activities', 'Vehicles', 'Weapons', 'Outfits', 'Trophies'];

export default function PlayClient({
  userId,
  paid = false,
  guide,
  game,
  sections: initialSections,
  entries: initialEntries,
  gameMap,
}: {
  userId: string;
  /** a paying member: can use the AI review */
  paid?: boolean;
  guide: { id: string; title: string; body: string; images: Record<string, string>; status: string; gameId: string; pins?: Pin[]; spoilerFree?: boolean; sessionLog?: boolean; setup?: Setup | null };
  game: Pick<Game, 'id' | 'name' | 'art' | 'cover_url'>;
  sections: { id: string; name: string; totals?: Totals; mine?: boolean }[];
  entries: NewEntry[];
  gameMap: (GameMap & { mine: boolean }) | null;
}) {
  const router = useRouter();
  const [body, setBody] = useState(guide.body);
  const [shots, setShots] = useState<Shot[] | null>([]);
  const [showShots, setShowShots] = useState(false);
  const [images, setImages] = useState(guide.images);
  const [title, setTitle] = useState(guide.title);
  const [status, setStatus] = useState(guide.status);
  const [opts, setOpts] = useState({ spoilerFree: !!guide.spoilerFree, log: !!guide.sessionLog });
  const [showOpts, setShowOpts] = useState<'' | 'opts' | 'log'>('');
  const [setup, setSetup] = useState<Setup>(guide.setup || {});
  const [setupOpen, setSetupOpen] = useState(false);
  const PART = partName(setup);
  const modes = useMemo(() => MODES.map((m) => (m.k === 'mission' ? { ...m, label: PART, hint: `${PART} 3 – Name` } : m)), [PART]);
  const kindLabel = (k: string) => (k === 'mission' ? PART : KIND_LABEL[k]);
  const [sections, setSections] = useState(initialSections);
  const [entries, setEntries] = useState(initialEntries);
  const [gpins, setGpins] = useState<Pin[]>(guide.pins || []);
  const [stepSpot, setStepSpot] = useState<Spot | null>(null);
  const [showPin, setShowPin] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode | null>(null);
  const [text, setText] = useState('');
  const [unv, setUnv] = useState(false);
  const [toComp, setToComp] = useState(false);
  const [col, setCol] = useState({ section: '', newSection: '', sub: '', location: '', note: '' });
  const [sheetErr, setSheetErr] = useState('');
  const [editMode, setEditMode] = useState(false);
  const actsRef = useRef<HTMLDivElement>(null);
  const [actsGone, setActsGone] = useState(false);
  useEffect(() => {
    // once the header's Edit button scrolls away, a floating copy stays on screen
    const el = actsRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setActsGone(!e.isIntersecting && e.boundingClientRect.top < 0));
    io.observe(el);
    return () => io.disconnect();
  }, []);
  // switching between reading and editing keeps the same heading or step at the same place on screen
  const anchor = useRef<{ sel: string; off: number; ratio: number } | null>(null);
  const toggleEdit = () => {
    const top = (document.querySelector('header.top')?.getBoundingClientRect().bottom || 0) + 8;
    const doc = document.querySelector('.playdoc');
    let sel = '',
      off = 0;
    for (const el of doc?.querySelectorAll<HTMLElement>('[id^="s-"], [id^="m-"], input[data-c]') || []) {
      const box = (el.matches('input') ? el.closest<HTMLElement>('.chk, li') || el : el).getBoundingClientRect();
      if (box.bottom < top) continue;
      sel = el.id ? `[id="${CSS.escape(el.id)}"]` : `input[data-c="${CSS.escape(el.dataset.c!)}"]`;
      off = box.top;
      break;
    }
    const max = document.documentElement.scrollHeight - innerHeight;
    anchor.current = { sel, off, ratio: max > 0 ? scrollY / max : 0 };
    setEditMode((v) => !v);
    setOpenBlock(null);
    setInsertAt(null);
    setMode(null);
  };
  useLayoutEffect(() => {
    const a = anchor.current;
    if (!a) return;
    anchor.current = null;
    const el = a.sel ? document.querySelector<HTMLElement>(`.playdoc ${a.sel}`) : null;
    if (el) {
      const box = (el.matches('input') ? el.closest<HTMLElement>('.brow, .chk, li') || el : el).getBoundingClientRect();
      scrollTo({ top: scrollY + box.top - a.off, behavior: 'instant' });
    } else scrollTo({ top: a.ratio * (document.documentElement.scrollHeight - innerHeight), behavior: 'instant' });
  }, [editMode]);
  const [openBlock, setOpenBlock] = useState<{ i: number } | null>(null);
  // in edit mode: new things from the bar below go before block `insertAt` (past the end: at the end)
  const [insertAt, setInsertAt] = useState<number | null>(null);
  const [draft, setDraft] = useState<Editable | null>(null);
  const [editingEntry, setEditingEntry] = useState<EditEntry | null>(null);
  const [checking, setChecking] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  // from the checker: open the step (or heading) on a body line in the block editor
  const openLine = (line: number) => {
    const i = splitBlocks(body).findIndex((b) => line >= b.start && line < b.end);
    setChecking(false);
    setReviewing(false);
    if (i < 0) return;
    setEditMode(true);
    setMode(null);
    startEdit(i);
    setTimeout(() => document.querySelector(`[data-bi="${i}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 80);
  };
  const secRef = useRef<HTMLSelectElement>(null);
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

  useKeyboard();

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

  const totals = useMemo(() => Object.fromEntries(sections.map((s) => [s.id, s.totals || {}])), [sections]);
  const [again, setAgain] = useState<{ name: string; label: string } | null>(null);
  async function setTotal(sectionId: string, key: string, what: string) {
    const sec = sections.find((s) => s.id === sectionId);
    if (!sec) return;
    const n = askTotal(what, sec.totals?.[key]);
    if (n === undefined) return;
    const res = await saveTotal(sectionId, sec.totals || {}, key, n);
    if (typeof res === 'string') return toast(res);
    setSections((all) => all.map((s) => (s.id === sectionId ? { ...s, totals: res } : s)));
    toast(n ? `Counting ${what}: ${n} in total` : `Stopped counting ${what}`);
  }
  const entryMap = useMemo(() => {
    const color = new Map(sections.map((s, i) => [s.id, { name: s.name, color: COMP_COLORS[i % COMP_COLORS.length] }]));
    const m: Record<string, EntryInfo> = {};
    for (const e of applyCounts(entries, totals)) {
      const s = color.get(e.sectionId);
      if (s) m[e.key] = { ...e, sectionName: s.name, color: s.color };
    }
    return m;
  }, [sections, entries, totals]);
  const pins = useMemo(() => {
    const color = new Map(sections.map((s, i) => [s.id, { name: s.name, color: COMP_COLORS[i % COMP_COLORS.length] }]));
    return entries.filter((e) => e.x != null && e.y != null).map((e) => ({ id: e.key, x: e.x!, y: e.y!, label: e.name, note: e.location, color: color.get(e.sectionId)?.color, group: color.get(e.sectionId)?.name }));
  }, [entries, sections]);
  const unplaced = entries.filter((e) => e.x == null);
  // compendium pins plus this guide's step pins, for every map in Play mode
  const mapPins = useMemo<MapPin[]>(() => [...pins, ...gpins.filter(isStepPin).map((p) => ({ id: 'step:' + p.id, x: p.x, y: p.y, label: p.label, color: STEP_COLOR, group: 'Steps of this guide' }))], [pins, gpins]);
  const r = useMemo(() => render({ id: guide.id, game_id: guide.gameId, title, body, pins: gpins, images, map: null, setup }, entryMap), [guide.id, guide.gameId, title, body, images, entryMap, gpins, setup]);
  const missables = (body.match(/^:::warn/gm) || []).length;
  const linked = Object.keys(r.entryChecks).length;
  const unverified = (body.match(/^[-*] \[[ x]\] \?\s/gim) || []).length;

  // after an add, keep the newest addition just above the bottom bar while the panel closes
  // and the keyboard drops (both move the page); any touch or scroll by the reader stops it
  const stickUntil = useRef(0);
  const stickToEnd = useCallback(() => {
    if (Date.now() > stickUntil.current) return;
    const end = endRef.current,
      dock = document.querySelector('.playdock');
    if (!end || !dock) return;
    const gap = end.getBoundingClientRect().bottom - (dock.getBoundingClientRect().top - 14);
    if (Math.abs(gap) > 2) scrollBy({ top: gap, behavior: 'instant' });
  }, []);
  const scrollEnd = useCallback(() => {
    stickUntil.current = Date.now() + 1600;
    for (const t of [0, 60, 180, 400, 700, 1100, 1500]) setTimeout(stickToEnd, t);
  }, [stickToEnd]);
  useLayoutEffect(() => {
    stickToEnd();
  });
  useEffect(() => {
    const stop = () => (stickUntil.current = 0);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', stickToEnd);
    addEventListener('resize', stickToEnd);
    addEventListener('touchmove', stop, { passive: true });
    addEventListener('wheel', stop, { passive: true });
    const ro = new ResizeObserver(stickToEnd);
    const dock = document.querySelector('.playdock');
    if (dock) ro.observe(dock);
    ro.observe(document.body);
    return () => {
      vv?.removeEventListener('resize', stickToEnd);
      removeEventListener('resize', stickToEnd);
      removeEventListener('touchmove', stop);
      removeEventListener('wheel', stop);
      ro.disconnect();
    };
  }, [stickToEnd]);

  const blocks = useMemo(() => splitBlocks(body), [body]);

  function apply(res: PlayResult, u?: Undo, inPlace = false) {
    if (res.error) {
      // the guide changed elsewhere: show it as it is now, and pick the spot again
      if (res.body !== undefined) {
        setBody(res.body);
        setInsertAt(null);
      }
      if (res.pins) setGpins(res.pins);
      toast(res.error);
      return false;
    }
    if (res.body !== undefined) setBody(res.body);
    if (res.images) setImages(res.images);
    if (res.pins) setGpins(res.pins);
    if (res.sections?.length) setSections((s) => [...s, ...res.sections!.map((x) => ({ ...x, totals: {}, mine: true }))]);
    if (res.entries?.length) setEntries((e) => [...e.filter((x) => !res.entries!.some((n) => n.key === x.key)), ...res.entries!]);
    // undo only takes things off the end of the guide, so an insert in the middle is changed in Edit instead
    if (inPlace) return true;
    if (u) setUndo((s) => [...s.slice(-19), u]);
    scrollEnd();
    return true;
  }

  /** Where the next addition goes: undefined for the end of the guide. */
  function insertArg(): InsertAt | undefined {
    const b = insertAt == null ? undefined : blocks[insertAt];
    return b ? { line: b.start, expect: body } : undefined;
  }
  /** After an insert, the next one goes below it, so several in a row stay in order. */
  function inserted(added: string, what: string) {
    if (insertAt == null) return;
    const n = Math.max(1, splitBlocks(added).length);
    setInsertAt(insertAt + n);
    toast(`${what}. The next one goes below it.`);
    setTimeout(() => document.querySelector('.insmark')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 80);
  }

  function open(m: Mode) {
    if (m === 'photo') {
      setMode(null);
      setShowShots(true);
      return;
    }
    setMode((cur) => (cur === m ? null : m));
    setAgain(null);
    setSheetErr('');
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
    let keepFocus = true;
    const at = insertArg();
    try {
      if (mode === 'collect' || (mode === 'step' && toComp)) {
        const section = col.section === '__new' ? col.newSection.trim() : col.section;
        if (!section) {
          setSheetErr(col.section === '__new' ? 'Type a name for the new category.' : 'Pick a compendium category first.');
          keepFocus = false;
          requestAnimationFrame(() => secRef.current?.focus());
          return;
        }
        setSheetErr('');
        const res = await addCollectible(guide.id, { section, name: t, subcategory: col.sub, location: col.location, note: col.note, unverified: unv, x: spot?.x ?? null, y: spot?.y ?? null }, at);
        if (apply(res, res.added ? { text: res.added, keys: res.keys, label: 'collectible' } : undefined, !!at)) {
          const sid = res.sections?.[0]?.id || (col.section === '__new' ? sections.find((s) => s.name.toLowerCase() === section.toLowerCase())?.id : col.section);
          if (sid) {
            localStorage.setItem(SEC_KEY, sid);
            setCol({ section: sid, newSection: '', sub: col.sub, location: '', note: '' });
          } else setCol((c) => ({ ...c, location: '', note: '' }));
          setText('');
          setUnv(false);
          setSpot(null);
          if (res.reused && res.entries?.length) setEntries((e) => e.map((x) => (x.key === res.entries![0].key ? res.entries![0] : x)));
          setMode(null);
          const secName = sid ? sections.find((s) => s.id === sid)?.name || section : section;
          setAgain({ name: bumpName(t) || '', label: col.sub.trim() || secName });
          toast(res.reused ? 'Already in the compendium, linked this step to it' : `Added to the compendium${res.entries?.[0]?.unverified ? ' (unverified)' : ''}`);
          if (res.added) inserted(res.added, res.reused ? 'Linked to the entry already in the compendium' : 'Added to the compendium');
        }
      } else if (mode === 'paste') {
        const section = col.section === '__new' ? col.newSection.trim() || 'Collectibles' : sections.find((s) => s.id === col.section)?.name || 'Collectibles';
        const res = await pasteNotes(guide.id, t, section, at);
        if (apply(res, res.added ? { text: res.added, keys: res.keys, label: 'pasted notes' } : undefined, !!at)) {
          setText('');
          setMode(null);
          toast(`Notes added${res.entries?.length ? `, ${res.entries.length} collectible${res.entries.length === 1 ? '' : 's'} in the compendium` : ''}`);
          if (res.added) inserted(res.added, 'Notes added');
        }
      } else {
        let add = markup(mode, t);
        let stepPins: Pin[] | undefined;
        if (mode === 'step' && spot) {
          const pid = newPinId(gpins);
          add += ` @pin(${pid})`;
          stepPins = [...gpins.filter(isStepPin), { id: pid, x: spot.x, y: spot.y, cat: 'step', label: pinLabel(add) }];
        }
        const res = await appendLines(guide.id, add, stepPins, at);
        if (apply(res, { text: add, label: modes.find((x) => x.k === mode)!.label.toLowerCase() }, !!at)) {
          inserted(add, `${modes.find((x) => x.k === mode)!.label} added`);
          setText('');
          setUnv(false);
          setSpot(null);
          // done: close the panel; the bar below opens it again for the next one
          setMode(null);
        }
      }
    } finally {
      setBusy(false);
      // on phones, refocusing after a save brings no keyboard but leaves the page in typing layout
      if (keepFocus && !window.matchMedia('(pointer: coarse)').matches) requestAnimationFrame(() => inputRef.current?.focus());
    }
  }

  useEffect(() => {
    loadShots(game.id).then(setShots);
  }, [game.id]);
  const blockHtml = useMemo(
    () => blocks.map((b) => render({ id: guide.id, game_id: guide.gameId, title, body: b.raw, pins: gpins, images, map: null }, entryMap).html),
    [blocks, guide.id, guide.gameId, title, images, entryMap, gpins],
  );
  const subcats = useMemo(() => {
    const m: Record<string, string[]> = {};
    for (const e of entries) {
      const n = e.category?.trim();
      if (!n) continue;
      const list = (m[e.sectionId] ||= []);
      if (!list.includes(n)) list.push(n);
    }
    return m;
  }, [entries]);

  function startEdit(i: number) {
    setOpenBlock({ i });
    setInsertAt(null);
    const d: Editable = toEditable(blocks[i]);
    setDraft(d);
    const p = d.pins?.length ? gpins.find((x) => x.id === d.pins![0]) : null;
    setStepSpot(p ? { x: p.x, y: p.y } : null);
  }

  async function saveBody(next: string, msg: string, stepPins?: Pin[]) {
    setBusy(true);
    const res = await editBody(guide.id, body, next, stepPins);
    setBusy(false);
    if (res.pins) setGpins(res.pins);
    if (res.error) {
      if (res.body !== undefined) setBody(res.body);
      toast(res.error);
      return false;
    }
    setBody(res.body!);
    setUndo([]);
    setInsertAt(null);
    toast(msg);
    return true;
  }

  async function saveBlock() {
    if (!openBlock || !draft) return;
    // the step's map pin: move it, add one, or drop it
    let d = draft;
    let stepPins = gpins.filter(isStepPin);
    const changed = d.kind === 'step' && (stepSpot || d.pins?.length);
    if (d.kind === 'step') {
      const cur = d.pins?.length ? stepPins.find((p) => p.id === d.pins![0]) : undefined;
      const label = pinLabel(d.text);
      if (stepSpot && cur) stepPins = stepPins.map((p) => (p.id === cur.id ? { ...p, x: stepSpot.x, y: stepSpot.y, label } : p));
      else if (stepSpot) {
        const pid = newPinId(gpins);
        stepPins = [...stepPins, { id: pid, x: stepSpot.x, y: stepSpot.y, cat: 'step', label }];
        d = { ...d, pins: [...(d.pins || []).filter((k) => stepPins.some((p) => p.id === k)), pid] };
      } else if (d.pins?.length) d = { ...d, pins: [] };
    } else if (d.pins?.length) d = { ...d, pins: [] };
    const markupText = fromEditable(d);
    if (!draft.text.trim() && draft.kind !== 'photo') return toast('Type something, or use Delete.');
    const b = blocks[openBlock.i];
    const next = replaceLines(body, b.start, b.end, markupText);
    if (await saveBody(next, 'Saved', changed ? stepPins : undefined)) {
      setOpenBlock(null);
      setDraft(null);
    }
  }

  // a compendium entry made from the step editor; the step links it when saved
  async function newEntryFor(input: { section: string; name: string; subcategory: string; unverified: boolean }): Promise<NewEntry | string> {
    const res = await createEntry(guide.id, input);
    if (res.error || !res.entry) return res.error || 'Could not add it.';
    if (res.sections?.length) setSections((s) => [...s, ...res.sections!.map((x) => ({ ...x, totals: {}, mine: true }))]);
    setEntries((e) => [...e.filter((x) => x.key !== res.entry!.key), res.entry!]);
    if (res.entry.sectionId) localStorage.setItem(SEC_KEY, res.entry.sectionId);
    if (res.reused) toast(`“${res.entry.name}” is already in the compendium, so this step links to it`);
    else if (entries.some((x) => x.key !== res.entry!.key && x.sectionId === res.entry!.sectionId && x.name.trim().toLowerCase() === res.entry!.name.trim().toLowerCase())) toast(`Added another “${res.entry.name}” with its own number`);
    return res.entry;
  }

  async function deleteBlock() {
    if (!openBlock) return;
    const b = blocks[openBlock.i];
    const e = toEditable(b);
    const mineEntries = e.entries.map((k) => entries.find((x) => x.key === k)).filter((x): x is NewEntry => !!x);
    if (!confirm(`Delete this ${kindLabel(b.kind).toLowerCase()}?`)) return;
    if (!(await saveBody(replaceLines(body, b.start, b.end, ''), 'Deleted'))) return;
    setOpenBlock(null);
    setDraft(null);
    for (const en of mineEntries) {
      if (body.split(`@entry(${en.key})`).length > 2) continue; // still used by another step
      if (!confirm(`Also delete “${en.name}” from the compendium?`)) continue;
      const { count } = await supabaseBrowser().from('compendium_entries').delete({ count: 'exact' }).eq('id', en.id);
      if (count) setEntries((x) => x.filter((v) => v.id !== en.id));
      else toast('Only the person who added that entry can delete it.');
    }
  }

  async function move(i: number, dir: -1 | 1) {
    if (busy) return;
    const next = moveBlock(body, blocks, i, dir);
    if (next === body) return;
    if (await saveBody(next, 'Moved')) setOpenBlock((o) => (o ? { i: i + dir } : o));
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
    if (!f) return;
    setSheetErr('');
    if (f.type && !f.type.startsWith('image/')) return setSheetErr(`That file is not an image (${f.type}). Pick a JPG or PNG.`);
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
      if (res.error) setSheetErr('The map was not saved: ' + res.error);
      else {
        setSheetErr('');
        setGmap({ ...res.map!, heightPx: res.map!.heightPx, mine: true });
        toast(big ? 'High-detail map saved.' : 'Map saved. Tap a spot to place things on it.');
      }
    } catch (e) {
      setSheetErr('The map was not saved: ' + ((e as Error).message || String(e)));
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
      setInsertAt(null);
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

  async function removeGuide() {
    const steps = r.checks.length;
    const what = status === 'published' ? 'This guide is published: readers will lose it, with their ticks and comments.' : 'Only you can see this draft.';
    if (!confirm(`Delete “${title}” for good?\n\n${what}${steps ? `\nIt has ${steps} step${steps === 1 ? '' : 's'}.` : ''}\nCompendium entries you added stay in the compendium.`)) return;
    if (steps > 5 && !confirm('Really delete it? This cannot be undone.')) return;
    setBusy(true);
    const res = await deleteGuide(guide.id);
    if (res.error) {
      setBusy(false);
      return toast(res.error);
    }
    router.replace(`/games/${res.gameId || game.id}`);
  }

  async function unpublish() {
    if (!confirm('Take this guide back to a private draft? Readers will no longer see it until you publish again.')) return;
    setBusy(true);
    const res = await unpublishGuide(guide.id);
    setBusy(false);
    if (res.error) toast(res.error);
    else {
      setStatus('draft');
      toast('Back to draft: only you can see it');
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

  /** From a step's editor: the bar below now adds before block `i` instead of at the end. */
  function addAt(i: number) {
    setOpenBlock(null);
    setDraft(null);
    setMode(null);
    setInsertAt(i);
    setTimeout(() => document.querySelector('.insmark')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 80);
  }
  const short = (b?: (typeof blocks)[number]) => {
    if (!b) return '';
    const t = b.kind === 'photo' ? toEditable(b).text || 'the photo' : toEditable(b).text.replace(/\s+/g, ' ');
    return t.length > 44 ? t.slice(0, 42).trimEnd() + '…' : t;
  };
  const insWhere = insertAt == null ? '' : insertAt > 0 ? `below “${short(blocks[insertAt - 1])}”` : `above “${short(blocks[0])}”`;
  const insMark =
    insertAt != null ? (
      <div className="insmark" role="status">
        <span>
          <b>New steps go here</b>
          <small>Use Step, Compendium or any button below</small>
        </span>
        <button type="button" className="linkbtn" onClick={() => setInsertAt(null)}>
          Back to the end
        </button>
      </div>
    ) : null;

  const current = modes.find((m) => m.k === mode);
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
                <b>{r.toc.filter((t) => t.lv === 1).length}</b> {partPlural(setup).toLowerCase()}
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
          <div className="ph-acts" ref={actsRef}>
            <button type="button" className={'btn' + (editMode ? ' pri' : '')} aria-pressed={editMode} onClick={toggleEdit}>
              {editMode ? 'Done editing' : '✎ Edit'}
            </button>
            <button type="button" className="btn" onClick={() => setChecking(true)}>
              ✓ Check my guide
            </button>
            <button type="button" className="btn" onClick={() => setReviewing(true)} title="An AI editor reads your guide and says where it could improve">
              ✨ Review my guide{paid ? '' : ' 🔒'}
            </button>
            <button type="button" className="btn" onClick={() => setSetupOpen(true)} title="Your own section name, emoji markers, tags, pin types and reader tools">
              🧩 Guide setup
            </button>
            <button type="button" className="btn" onClick={() => setShowOpts('opts')}>
              ⚙ Options
            </button>
            {opts.log ? (
              <button type="button" className="btn" onClick={() => setShowOpts('log')}>
                🕒 Session log
              </button>
            ) : null}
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
            ) : (
              <button type="button" className="btn" onClick={unpublish} disabled={busy}>
                Back to draft
              </button>
            )}
            <button type="button" className="linkbtn danger-t" onClick={removeGuide} disabled={busy}>
              Delete guide
            </button>
            <span className={'ph-status' + (status === 'draft' ? ' draft' : '')} title={status === 'draft' ? 'Only you can see this guide' : 'Readers see every change right away'}>
              <i aria-hidden="true" />
              {status === 'draft' ? 'Draft, only you can see it' : 'Published, changes are live'}
            </span>
          </div>
        </div>
      </header>

      {actsGone ? (
        <button type="button" className={'btn editfab' + (editMode ? ' pri' : '')} aria-pressed={editMode} onClick={toggleEdit}>
          {editMode ? 'Done editing' : '✎ Edit'}
        </button>
      ) : null}
      <div className="wrap playdoc">
        {editMode ? (
          <div className="blist">
            <p className="mute small" style={{ margin: '0 0 6px' }}>
              Tap anything to change it, move it, delete it, or add something above or below it.
            </p>
            {blocks.map((b, i) => {
              const isOpen = openBlock?.i === i;
              return (
                <div key={b.start + ':' + b.raw.slice(0, 20)} data-bi={i}>
                  {insertAt === i ? insMark : null}
                  {isOpen && draft ? (
                    <BlockEditor
                      draft={draft}
                      setDraft={setDraft}
                      busy={busy}
                      imageSrc={draft.image && images[draft.image] ? mediaUrl(images[draft.image]) : ''}
                      linked={draft.entries.map((k) => entries.find((x) => x.key === k)).filter((x): x is NewEntry => !!x)}
                      allEntries={entries}
                      sections={sections}
                      onCreateEntry={newEntryFor}
                      secKey={SEC_KEY}
                      onEditEntry={(e) => setEditingEntry(e)}
                      map={gmap}
                      knownTags={[...new Set([...r.legend.map((k) => k.tag), ...(setup.tags || []), ...r.tags])]}
                      mapPins={mapPins}
                      spot={stepSpot}
                      onSpot={setStepSpot}
                      onSave={saveBlock}
                      onCancel={() => setOpenBlock(null)}
                      onDelete={deleteBlock}
                      onUp={i > 0 ? () => move(i, -1) : undefined}
                      onDown={i < blocks.length - 1 ? () => move(i, 1) : undefined}
                      onAddAbove={() => addAt(i)}
                      onAddBelow={() => addAt(i + 1)}
                    />
                  ) : (
                    <button type="button" className={'brow k-' + b.kind} onClick={() => startEdit(i)}>
                      <span className="brow-k">{kindLabel(b.kind)}</span>
                      <span className="brow-v doc" dangerouslySetInnerHTML={{ __html: blockHtml[i] }} />
                    </button>
                  )}
                </div>
              );
            })}
            {insertAt != null && insertAt >= blocks.length ? insMark : null}
            {!blocks.length ? <p className="mute">Nothing written yet.</p> : null}
          </div>
        ) : (
          <article
            className="doc"
            onClick={(e) => {
              const b = (e.target as HTMLElement).closest<HTMLElement>('.pinchip[data-pin]');
              if (b && gmap) return setShowPin('step:' + b.dataset.pin);
              // a compendium item opens its own page, which leads back here
              const ent = (e.target as HTMLElement).closest<HTMLElement>('.entchip[data-entry]');
              if (ent) {
                e.preventDefault();
                sessionStorage.setItem('wm:from-guide', guide.id);
                router.push(`/games/${game.id}/compendium/${ent.dataset.entry}?from=${guide.id}`);
              }
            }}
            dangerouslySetInnerHTML={{ __html: r.html || '<p class="mute">Your guide starts here.</p>' }}
          />
        )}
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
        {insertAt != null && editMode ? (
          <div className="insbar">
            <span>
              Adding <b>{insWhere}</b>
            </span>
            <button type="button" className="linkbtn" onClick={() => setInsertAt(null)}>
              Cancel
            </button>
          </div>
        ) : null}
        {mode && current ? (
          <form className="sheet" onSubmit={submit}>
            <div className="sheet-h">
              <b>{mode === 'paste' ? 'Paste your notes' : mode === 'map' ? `${game.name} map` : `Add ${current.label.toLowerCase()}`}</b>
              <button type="button" className="x" onClick={() => setMode(null)} aria-label="Close">
                ×
              </button>
            </div>
            {sheetErr ? (
              <p className="err danger sheet-err" role="alert">
                {sheetErr}
              </p>
            ) : null}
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
                  <MapView map={gmap} pins={mapPins} onPlace={placeKey ? placeExisting : undefined} />
                  <div className="secpick">
                    <select value={placeKey} onChange={(e) => setPlaceKey(e.target.value)} aria-label="Entry to place">
                      <option value="">{unplaced.length ? `Place an entry (${unplaced.length} not on the map yet)…` : 'Move an entry…'}</option>
                      {(unplaced.length ? unplaced : entries).map((e) => (
                        <option key={e.key} value={e.key}>
                          {e.name}
                        </option>
                      ))}
                    </select>
                    <div className="mute small">{placeKey ? 'Now tap its spot on the map, or an existing pin to share its spot.' : `${pins.length} of ${entries.length} entries are on the map. Pinch or use + to zoom.`}</div>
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
                  placeholder={'# Mission 3 – Name\n- Cross the bridge, talk to the guard\n! MISSABLE: the silver ring, before mission 5\nC Hidden chest – behind the waterfall (photo 12)\n? Shops unlock after this'}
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
            {mode === 'step' && !toComp && gmap ? (
              <div className="spotrow">
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setPickSpot(spot);
                    setPicking(true);
                  }}
                >
                  {spot ? '📍 Pinned on the map · change' : '📍 Pin on map (optional)'}
                </button>
                {spot ? (
                  <button type="button" className="linkbtn" onClick={() => setSpot(null)}>
                    Remove
                  </button>
                ) : null}
              </div>
            ) : null}
            {needsSection ? (
              <div className="secpick">
                <select ref={secRef} className={sheetErr && !col.section ? 'bad' : ''} value={col.section} onChange={(e) => { setCol({ ...col, section: e.target.value, sub: '' }); setSheetErr(''); }} aria-label="Compendium category">
                  <option value="">Compendium category…</option>
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                  <option value="__new">+ New category</option>
                </select>
                {col.section === '__new' ? (
                  <>
                    <input type="text" value={col.newSection} onChange={(e) => setCol({ ...col, newSection: e.target.value })} placeholder="Category name, e.g. Weapons" maxLength={80} list="secideas" />
                    <datalist id="secideas">
                      {SECTION_IDEAS.filter((n) => !sections.some((s) => s.name.toLowerCase() === n.toLowerCase())).map((n) => (
                        <option key={n} value={n} />
                      ))}
                    </datalist>
                  </>
                ) : null}
                {mode !== 'paste' ? (
                  <>
                    <input type="text" value={col.sub} onChange={(e) => setCol({ ...col, sub: e.target.value })} placeholder="Sub-category (optional), e.g. Melee" maxLength={60} list="subideas" />
                    <datalist id="subideas">
                      {(subcats[col.section] || []).map((n) => (
                        <option key={n} value={n} />
                      ))}
                    </datalist>
                    {col.section && col.section !== '__new' ? <CountLine sec={sections.find((s) => s.id === col.section)} sub={col.sub.trim()} next={nextCount(entries, totals, col.section, col.sub)} onSet={setTotal} /> : null}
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
        {again && !mode ? (
          <div className="againbar">
            <button
              type="button"
              className="btn"
              onClick={() => {
                const name = again.name;
                open('collect');
                setText(name);
              }}
            >
              ＋ Another {again.label}
              {again.name ? <small>{again.name}</small> : null}
            </button>
            <button type="button" className="linkbtn" onClick={() => setAgain(null)} aria-label="Hide">
              ✕
            </button>
          </div>
        ) : null}
        <nav className="playbar" aria-label="Add to the guide">
          {modes.map((m) => (
            <button key={m.k} type="button" className={mode === m.k ? 'on' : ''} onClick={() => open(m.k)} aria-pressed={mode === m.k}>
              <i aria-hidden="true">{m.icon}</i>
              {m.label}
              {m.k === 'photo' && shots?.length ? <b className="pbadge">{shots.length}</b> : null}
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
      {showPin && gmap ? <StepMap title={`${game.name} map`} map={gmap} pins={mapPins} focus={showPin} onClose={() => setShowPin(null)} /> : null}
      {setupOpen ? (
        <GuideSetup
          initial={setup}
          onSave={async (s) => {
            const res = await saveSetup(guide.id, s);
            if (res.error) return res.error;
            setSetup(s);
            toast('Guide setup saved');
          }}
          onClose={() => setSetupOpen(false)}
        />
      ) : null}
      {showOpts ? (
        <GuideOptions guideId={guide.id} spoilerFree={opts.spoilerFree} log={opts.log} showLog={showOpts === 'log'} onChange={setOpts} onClose={() => setShowOpts('')} toast={toast} />
      ) : null}
      {checking ? (
        <GuideCheck
          body={body}
          entries={Object.values(entryMap)}
          totals={totals}
          sections={sections}
          hasMap={!!gmap}
          gameName={game.name}
          onSaveBody={saveBody}
          onEntryPatched={(id, patch) => setEntries((all) => all.map((e) => (e.id === id ? { ...e, ...patch } : e)))}
          onTotals={(sid, t) => setSections((all) => all.map((s) => (s.id === sid ? { ...s, totals: t } : s)))}
          onOpenLine={openLine}
          onEditEntry={(key) => {
            const e = entries.find((x) => x.key === key);
            setChecking(false);
            if (e) setEditingEntry({ ...e });
          }}
          onClose={() => setChecking(false)}
        />
      ) : null}
      {reviewing ? <GuideReview guideId={guide.id} paid={paid} body={body} onSaveBody={saveBody} onOpenLine={openLine} onClose={() => setReviewing(false)} /> : null}
      {showShots ? (
        <ShotInbox
          userId={userId}
          gameId={game.id}
          guideId={guide.id}
          body={body}
          blocks={blocks}
          entries={entries}
          shots={shots}
          setShots={setShots}
          onApplied={(res, msg) => {
            if (res.body !== undefined) setBody(res.body);
            if (res.images) setImages(res.images);
            if (msg) {
              setUndo([]);
              toast(msg);
            }
          }}
          onEntryImage={(id, path) => setEntries((x) => x.map((v) => (v.id === id ? { ...v, image: path } : v)))}
          onAddNow={() => {
            setShowShots(false);
            fileRef.current?.click();
          }}
          onClose={() => setShowShots(false)}
        />
      ) : null}
      {picking && gmap ? (
        <div className="mappick" role="dialog" aria-label="Place on the map">
          <div className="mappick-h">
            <b>
              {pickSpot ? 'Placed. Tap again to move it.' : `Tap where ${text.trim() || 'it'} is`}
              <small className="mappick-tip">Tap an existing pin to put it in the same spot.</small>
            </b>
            <button type="button" className="x" onClick={() => setPicking(false)} aria-label="Cancel">
              ×
            </button>
          </div>
          <MapView map={gmap} pins={mapPins} onPlace={(x, y) => setPickSpot({ x, y })} placed={pickSpot} />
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
      {editingEntry ? (
        <EntryEditor
          entry={editingEntry}
          userId={userId}
          sections={sections}
          subcats={subcats}
          deleteNote="Steps that link to it will show it as an unknown entry."
          map={gmap}
          pins={pins}
          onClose={() => setEditingEntry(null)}
          onTotals={(sid, t) => setSections((all) => all.map((s) => (s.id === sid ? { ...s, totals: t } : s)))}
          onSaved={(n) => {
            setEntries((x) => x.map((v) => (v.id === n.id ? { ...v, ...n, x: n.x ?? null, y: n.y ?? null, unverified: !!n.unverified } : v)));
            setEditingEntry(null);
            toast('Entry saved');
          }}
          onDeleted={(n) => {
            setEntries((x) => x.filter((v) => v.id !== n.id));
            setEditingEntry(null);
            toast('Entry deleted');
          }}
        />
      ) : null}
      <div className={'toast' + (toastMsg ? ' show' : '')} role="status" aria-live="polite">
        {toastMsg}
      </div>
    </div>
  );
}

function BlockEditor({
  draft,
  setDraft,
  busy,
  imageSrc,
  linked,
  allEntries = [],
  sections = [],
  onCreateEntry,
  secKey = '',
  onEditEntry,
  onSave,
  onCancel,
  onDelete,
  onUp,
  onDown,
  onAddAbove,
  onAddBelow,
  map,
  mapPins = [],
  spot,
  onSpot,
  knownTags = [],
}: {
  /** tags already used in this guide, for suggestions */
  knownTags?: string[];
  map?: GameMap | null;
  mapPins?: MapPin[];
  /** where this step is pinned on the game map */
  spot?: Spot | null;
  onSpot?: (s: Spot | null) => void;
  draft: Editable;
  setDraft: (d: Editable) => void;
  busy: boolean;
  imageSrc?: string;
  linked: NewEntry[];
  allEntries?: NewEntry[];
  sections?: { id: string; name: string }[];
  onCreateEntry?: (input: { section: string; name: string; subcategory: string; unverified: boolean }) => Promise<NewEntry | string>;
  /** localStorage key of the last compendium category used */
  secKey?: string;
  onEditEntry?: (e: NewEntry) => void;
  onSave: () => void;
  onCancel: () => void;
  onDelete?: () => void;
  onUp?: () => void;
  onDown?: () => void;
  /** the bar below then adds new steps or compendium items above (or below) this one */
  onAddAbove?: () => void;
  onAddBelow?: () => void;
}) {
  const set = (p: Partial<Editable>) => setDraft({ ...draft, ...p });
  const multi = draft.kind === 'warn' || draft.kind === 'text';
  const [placing, setPlacing] = useState(false);
  return (
    <form
      className="bedit"
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
      }}
    >
      <b className="brow-k">{KIND_LABEL[draft.kind]}</b>
      {draft.kind === 'photo' && imageSrc ? <img className="bedit-img" src={imageSrc} alt="" /> : null}
      {multi ? (
        <textarea autoFocus rows={4} value={draft.text} onChange={(e) => set({ text: e.target.value })} />
      ) : (
        <input autoFocus type="text" value={draft.text} onChange={(e) => set({ text: e.target.value })} placeholder={draft.kind === 'photo' ? 'Caption' : ''} maxLength={500} enterKeyHint="done" />
      )}
      {draft.kind === 'step' ? (
        <label className="unvtog">
          <input type="checkbox" checked={draft.unverified} onChange={(e) => set({ unverified: e.target.checked })} /> Not sure yet
        </label>
      ) : null}
      {linked.length ? (
        <div className="bedit-ents">
          {linked.map((e) => (
            <span key={e.key} className="bedit-ent">
              <button type="button" className="btn sm" onClick={() => onEditEntry?.(e)}>
                ◆ {e.name} · edit
              </button>
              <button type="button" className="x" aria-label={`Unlink ${e.name} from this step`} title="Unlink from this step" onClick={() => set({ entries: draft.entries.filter((k) => k !== e.key) })}>
                ×
              </button>
            </span>
          ))}
        </div>
      ) : null}
      {draft.kind === 'step' ? <TagField tags={draft.tags || []} known={knownTags} onChange={(tags) => set({ tags })} /> : null}
      {draft.kind === 'step' && map && onSpot ? (
        <div className="spotrow">
          <button type="button" className={'btn sm' + (spot ? '' : ' pri')} onClick={() => setPlacing(true)}>
            {spot ? '📍 On the map · move' : '📍 Pin this step on the map'}
          </button>
          {spot ? (
            <button type="button" className="linkbtn" onClick={() => onSpot(null)}>
              Remove pin
            </button>
          ) : null}
        </div>
      ) : null}
      {placing && map && onSpot ? (
        <PlacePin
          map={map}
          name={draft.text.trim() || 'this step'}
          start={spot}
          pins={mapPins}
          onPick={(s) => {
            onSpot(s);
            setPlacing(false);
          }}
          onClose={() => setPlacing(false)}
        />
      ) : null}
      {draft.kind === 'step' && onCreateEntry ? (
        <EntryLinker
          stepText={draft.text}
          unverified={draft.unverified}
          sections={sections}
          entries={allEntries.filter((e) => !draft.entries.includes(e.key))}
          onCreate={onCreateEntry}
          secKey={secKey}
          onLink={(k) => set({ entries: [...draft.entries, k] })}
        />
      ) : null}
      <div className="bedit-f">
        {onDelete ? (
          <button type="button" className="btn sm danger-t" onClick={onDelete} disabled={busy}>
            Delete
          </button>
        ) : null}
        {onUp || onDown ? (
          <span className="bedit-mv">
            <button type="button" className="btn sm" onClick={onUp} disabled={!onUp || busy} aria-label="Move up">
              ↑
            </button>
            <button type="button" className="btn sm" onClick={onDown} disabled={!onDown || busy} aria-label="Move down">
              ↓
            </button>
          </span>
        ) : null}
        <span style={{ flex: 1 }} />
        <button type="button" className="btn sm" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn sm pri" disabled={busy}>
          {busy ? 'Saving…' : 'Save'}
        </button>
      </div>
      {onAddAbove || onAddBelow ? (
        <div className="bedit-add">
          <button type="button" className="btn sm" onClick={onAddAbove} disabled={busy}>
            ＋ Add above
          </button>
          <button type="button" className="btn sm" onClick={onAddBelow} disabled={busy}>
            ＋ Add below
          </button>
        </div>
      ) : null}
    </form>
  );
}

/** In the step editor: link this step to a compendium entry, an existing one or a new one. */
function EntryLinker({
  stepText,
  unverified,
  sections,
  entries,
  onCreate,
  onLink,
  secKey,
}: {
  secKey: string;
  stepText: string;
  unverified: boolean;
  sections: { id: string; name: string }[];
  entries: NewEntry[];
  onCreate: (input: { section: string; name: string; subcategory: string; unverified: boolean }) => Promise<NewEntry | string>;
  onLink: (key: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [section, setSection] = useState('');
  const [newSection, setNewSection] = useState('');
  const [sub, setSub] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const secRef = useRef<HTMLSelectElement>(null);

  function start() {
    setName(stepText.split(/\s+[–—-]\s+/)[0].trim().slice(0, 120));
    const last = localStorage.getItem(secKey);
    setSection(sections.some((x) => x.id === last) ? last! : sections[0]?.id || '__new');
    setErr('');
    setOpen(true);
  }

  async function create() {
    const sec = section === '__new' ? newSection.trim() : section;
    if (!name.trim()) return setErr('Name the entry.');
    if (!sec) {
      setErr(section === '__new' ? 'Type a name for the new category.' : 'Pick a category.');
      return secRef.current?.focus();
    }
    setBusy(true);
    setErr('');
    const r = await onCreate({ section: sec, name, subcategory: sub, unverified });
    setBusy(false);
    if (typeof r === 'string') return setErr(r);
    onLink(r.key);
    setOpen(false);
    setNewSection('');
    setSub('');
  }

  if (!open)
    return (
      <button type="button" className="linkbtn" style={{ justifySelf: 'start', paddingLeft: 0 }} onClick={start}>
        ◆ Add to the compendium
      </button>
    );
  return (
    <div className="blink">
      <b className="small">Add to the compendium</b>
      {err ? (
        <p className="err danger small" role="alert">
          {err}
        </p>
      ) : null}
      {entries.length ? (
        <select
          value=""
          onChange={(e) => {
            if (!e.target.value) return;
            onLink(e.target.value);
            setOpen(false);
          }}
          aria-label="Link an entry that is already in the compendium"
        >
          <option value="">Link one already in the compendium…</option>
          {sections.map((sec) => {
            const list = entries.filter((e) => e.sectionId === sec.id);
            return list.length ? (
              <optgroup key={sec.id} label={sec.name}>
                {list.map((e) => (
                  <option key={e.key} value={e.key}>
                    {/* several with one name (Basketball, Basketball…): say which is which */}
                    {list.filter((x) => x.name.trim().toLowerCase() === e.name.trim().toLowerCase()).length > 1 ? `${e.name} · ${e.location?.trim() || e.key}` : e.name}
                  </option>
                ))}
              </optgroup>
            ) : null;
          })}
        </select>
      ) : null}
      <span className="mute small">{entries.length ? 'or make a new one:' : 'New entry:'}</span>
      <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Name, e.g. Hidden package #4" maxLength={120} aria-label="Entry name" />
      <select ref={secRef} value={section} onChange={(e) => setSection(e.target.value)} aria-label="Compendium category">
        {sections.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
        <option value="__new">+ New category…</option>
      </select>
      {section === '__new' ? <input type="text" value={newSection} onChange={(e) => setNewSection(e.target.value)} placeholder="Category name, e.g. Weapons" maxLength={80} aria-label="New category name" /> : null}
      <input type="text" value={sub} onChange={(e) => setSub(e.target.value)} placeholder="Sub-category (optional), e.g. Melee" maxLength={60} aria-label="Sub-category" />
      <div className="bedit-f">
        <span style={{ flex: 1 }} />
        <button type="button" className="btn sm" onClick={() => setOpen(false)}>
          Cancel
        </button>
        <button type="button" className="btn sm pri" onClick={create} disabled={busy}>
          {busy ? 'Adding…' : 'Add and link'}
        </button>
      </div>
    </div>
  );
}

/** Under the category picker: what number the next entry gets, or a way to start counting. */
function CountLine({ sec, sub, next, onSet }: { sec?: { id: string; name: string; totals?: Totals; mine?: boolean }; sub: string; next: { nth: number; total: number; label: string } | null; onSet: (id: string, key: string, what: string) => void }) {
  if (!sec) return null;
  if (next)
    return (
      <p className="countline">
        <b>
          #{next.nth} of {next.total}
        </b>{' '}
        {next.label || sec.name}, counted for you
        {sec.mine ? (
          <button type="button" className="linkbtn" onClick={() => onSet(sec.id, next.label, next.label || sec.name)}>
            Change total
          </button>
        ) : null}
        {sec.mine && sub && !next.label ? (
          <button type="button" className="linkbtn" onClick={() => onSet(sec.id, sub, sub)}>
            Count {sub} separately
          </button>
        ) : null}
      </p>
    );
  if (!sec.mine) return null;
  return (
    <p className="countline">
      <button type="button" className="linkbtn" onClick={() => onSet(sec.id, sub, sub || sec.name)}>
        # Count {sub || sec.name} (3/53)
      </button>
    </p>
  );
}

/** Step tags, for readers' route filters ("DLC only"). */
function TagField({ tags, known, onChange }: { tags: string[]; known: string[]; onChange: (t: string[]) => void }) {
  const [raw, setRaw] = useState(tags.join(', '));
  const sugg = known.filter((k) => !tags.includes(k));
  return (
    <div className="tagfield">
      <input type="text" value={raw} onChange={(e) => { setRaw(e.target.value); onChange(cleanTags(e.target.value)); }} onBlur={() => setRaw(cleanTags(raw).join(', '))} placeholder="Tags (optional): DLC, Hard mode, ⭐…" maxLength={120} aria-label="Tags" />
      {sugg.length ? (
        <div className="tagsugg">
          {sugg.slice(0, 6).map((k) => (
            <button key={k} type="button" className="chip" onClick={() => { const t = [...tags, k]; onChange(t); setRaw(t.join(', ')); }}>
              + {k}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
