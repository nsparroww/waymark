'use client';
import ShareButton from '@/components/ShareButton';
import ProgressMilestone from '@/components/ProgressMilestone';
import EmbedButton from '@/components/EmbedButton';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';
import { BOOKSM, fmtDate, render, TRICK_LEVELS, TYPES } from '@/lib/format';
import { toggleEntry, type CompData } from '@/lib/compendium';
import { localCompKey, toggleLocal } from '@/lib/localComp';
import { tipSite } from '@/lib/tips';
import { GRADE_LABEL, localTrophyKey, sortTrophies, trophySection } from '@/lib/trophies';
import { mountMap, type MapApi } from '@/lib/map-dom';
import { mountSplits, type SplitApi } from '@/lib/splits-dom';
import type { GuideDoc, GuideType } from '@/lib/types';
import { loadStepInfo, type StepInfo } from '@/lib/feedback';
import { GuideFix, QuestionsPanel, StepPanel } from '@/components/Feedback';
import dynamic from 'next/dynamic';
// the map (and its styles) load only when a reader opens it
const StepMap = dynamic(() => import('@/components/StepMap'), { ssr: false });
import FollowButton from '@/components/FollowButton';
import type { GameMap, MapPin } from '@/components/MapView';
import { isStepPin, STEP_COLOR } from '@/lib/steppins';
import { partName, toolOn } from '@/lib/setup';
import { guidePath } from '@/lib/guide-url';
import { changedSince, fingerprints, lastRead, saveRead } from '@/lib/lastread';

type Meta = { type: GuideType; version: number; updated_at: string; like_count: number; author: string; authorId?: string | null; isMine: boolean };

const ls = {
  get<T>(k: string, d: T): T {
    try {
      const v = localStorage.getItem(k);
      return v ? (JSON.parse(v) as T) : d;
    } catch {
      return d;
    }
  },
  set(k: string, v: unknown) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {}
  },
  del(k: string) {
    try {
      localStorage.removeItem(k);
    } catch {}
  },
};

export default function GuideReader({
  guide,
  meta,
  game,
  comp,
  initialProgress,
  initialLiked,
  userId,
  published = true,
  gameMap,
  spoilerFree = false,
  tipUrl = null,
  news = null,
}: {
  guide: GuideDoc;
  meta: Meta;
  game: { id: string; name: string };
  comp: CompData;
  initialProgress: string[] | null;
  initialLiked: boolean;
  userId?: string;
  published?: boolean;
  gameMap?: GameMap | null;
  /** author option: hide missions the reader has not reached yet */
  spoilerFree?: boolean;
  /** the author's Ko-fi/PayPal… link */
  tipUrl?: string | null;
  /** the writer's latest "What's new" note: shown to readers who were here before it */
  news?: { note: string; created_at: string } | null;
}) {
  const router = useRouter();
  const signedIn = initialProgress !== null;
  const r = useMemo(() => render(guide, comp.entries), [guide, comp.entries]);

  // --- "new since you last read": compare this visit with the reader's last one, then remember this one
  const [since, setSince] = useState<{ ids: string[]; news: { note: string; created_at: string } | null } | null>(null);
  useEffect(() => {
    if (meta.isMine || !published) return;
    const now = fingerprints(guide.body, r.toc.map((t) => t.id));
    if (!now) return;
    const prev = lastRead(guide.id);
    saveRead(guide.id, { at: new Date().toISOString(), v: meta.version, h: now });
    if (!prev) return;
    const ids = prev.v === meta.version ? [] : changedSince(prev, now);
    const freshNews = news && news.created_at > prev.at ? news : null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only history, read after hydration
    if (ids.length || freshNews) setSince({ ids, news: freshNews });
  }, [guide.id, guide.body, r.toc, meta.version, meta.isMine, published, news]);
  useEffect(() => {
    if (!since?.ids.length) return;
    const els = since.ids.map((id) => document.getElementById(id)).filter(Boolean) as HTMLElement[];
    els.forEach((el) => el.setAttribute('data-upd', 'Updated'));
    return () => els.forEach((el) => el.removeAttribute('data-upd'));
  }, [since]);
  const localKey = 'wm:p:' + guide.id;
  const setup = guide.setup;
  const PART = partName(setup);
  const on = (t: Parameters<typeof toolOn>[1]) => toolOn(setup, t);
  const hasMap = !!(guide.map && guide.pins.length);
  // step pins sit on the game map (guides without their own map)
  const stepPins = useMemo<MapPin[]>(() => (gameMap && !hasMap ? guide.pins.filter(isStepPin).map((p) => ({ id: p.id, x: p.x, y: p.y, label: p.label, color: STEP_COLOR, group: 'Steps' })) : []), [gameMap, hasMap, guide.pins]);
  // compendium items this guide links to, where they are on the map ("e:" + key)
  const entryPins = useMemo<MapPin[]>(
    () =>
      gameMap && !hasMap
        ? Object.keys(r.entryChecks)
            .map((k) => comp.entries[k])
            // a spot borrowed from one of this guide's own step pins is already on the map as that step
            .filter((e) => e && e.x != null && e.y != null && !e.pinFrom?.startsWith(guide.id + '|'))
            .map((e) => ({ id: 'e:' + e.key, x: e.x!, y: e.y!, label: e.name, note: e.location, color: e.color, group: e.sectionName, href: `/games/${game.id}/compendium/${e.key}`, image: e.image }))
        : [],
    [gameMap, hasMap, r.entryChecks, comp.entries, game.id, guide.id],
  );
  const guidePins = useMemo(() => [...stepPins, ...entryPins], [stepPins, entryPins]);
  const [stepMap, setStepMap] = useState<string | null>(null);

  const [done, setDone] = useState<Set<string>>(() => new Set(initialProgress || []));
  const doneRef = useRef(done);
  useLayoutEffect(() => {
    doneRef.current = done;
  }, [done]);
  const [manual, setManual] = useState(() => new Set(comp.manual));
  const [follow, setFollow] = useState(true);
  const [spoil, setSpoil] = useState(false);
  const [liked, setLiked] = useState(initialLiked);
  const [likes, setLikes] = useState(meta.like_count);
  const [sheet, setSheet] = useState<'' | 'toc' | 'map'>('');
  const [activeSec, setActiveSec] = useState(r.toc[0]?.id);
  const [toastMsg, setToastMsg] = useState('');
  const docRef = useRef<HTMLElement>(null);
  const mapEl = useRef<HTMLDivElement>(null);
  const mapApi = useRef<MapApi | null>(null);
  const activeSplit = useRef<SplitApi | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const toast = useCallback((m: string) => {
    setToastMsg(m);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(''), 2600);
  }, []);

  // --- phones: the header and the bottom bar step aside while the reader scrolls down, and come back on the way up
  useEffect(() => {
    const root = document.documentElement;
    let last = scrollY;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const y = scrollY;
        const max = (document.scrollingElement || root).scrollHeight - innerHeight;
        const d = y - last;
        if (y < 120 || y > max - 40) delete root.dataset.sd;
        else if (d > 8) root.dataset.sd = 'down';
        else if (d < -8) delete root.dataset.sd;
        else return;
        last = y;
      });
    };
    addEventListener('scroll', onScroll, { passive: true });
    return () => {
      removeEventListener('scroll', onScroll);
      cancelAnimationFrame(raf);
      delete root.dataset.sd;
    };
  }, []);

  // --- load local state; move anonymous ticks into the account after sign-in
  useEffect(() => {
    // Browser-only storage can only be read after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFollow(ls.get('wm:follow', true));
    setSpoil(ls.get<string>('wm:spoil', 'hide') === 'show');
    const local = ls.get<string[]>(localKey, []);
    if (!signedIn) {
      setDone(new Set(local));
      return;
    }
    if (local.length) {
      supabaseBrowser()
        .from('guide_progress')
        .upsert(local.map((c) => ({ guide_id: guide.id, check_id: c })), { onConflict: 'user_id,guide_id,check_id', ignoreDuplicates: true })
        .then(({ error }: { error: unknown }) => {
          if (error) return;
          ls.del(localKey);
          setDone((d) => new Set([...d, ...local]));
          toast('Ticks from this browser were saved to your account');
        });
    }
  }, [signedIn, localKey, guide.id, toast]);

  const persist = useCallback(
    async (ids: string[], on: boolean) => {
      const next = new Set(doneRef.current);
      ids.forEach((c) => (on ? next.add(c) : next.delete(c)));
      setDone(next);
      if (!signedIn) return ls.set(localKey, [...next]);
      const sb = supabaseBrowser();
      const { error } = on
        ? await sb.from('guide_progress').upsert(ids.map((c) => ({ guide_id: guide.id, check_id: c })), { onConflict: 'user_id,guide_id,check_id', ignoreDuplicates: true })
        : await sb.from('guide_progress').delete().eq('guide_id', guide.id).in('check_id', ids);
      if (error) toast('Could not save: ' + error.message);
    },
    [signedIn, localKey, guide.id, toast],
  );

  // route filters (28): collectibles only, hide done, edition tags; saved per guide in this browser
  const [filt, setFilt] = useState<Filt>(NO_FILT);
  const [showFilt, setShowFilt] = useState(false);
  const [showMore, setShowMore] = useState(false);
  useEffect(() => {
    const f = ls.get<Filt | null>('wm:filt:' + guide.id, null);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage, read after hydration
    if (f) setFilt({ ...NO_FILT, ...f });
  }, [guide.id]);
  const setF = (f: Filt) => {
    setFilt(f);
    ls.set('wm:filt:' + guide.id, f);
  };
  const filtOn = filt.coll || filt.hideDone || Object.keys(filt.tags).length > 0;
  const shown = useCallback(
    (c: string) => {
      if (filt.coll && !r.checkEntries[c]?.length) return false;
      if (filt.hideDone && done.has(c)) return false;
      const tg = r.checkTags[c] || [];
      for (const [t, how] of Object.entries(filt.tags)) {
        if (how === 'only' && !tg.includes(t)) return false;
        if (how === 'hide' && tg.includes(t)) return false;
      }
      return true;
    },
    [filt, r.checkEntries, r.checkTags, done],
  );
  const shownCount = filtOn ? r.checks.filter(shown).length : r.checks.length;
  const [upTo, setUpTo] = useState(false);
  const nextId = r.checks.find((c) => !done.has(c) && (!filtOn || shown(c))) || r.checks.find((c) => !done.has(c));
  const doneCount = r.checks.filter((c) => done.has(c)).length;

  // --- spoiler-free mode: missions after the one the reader is on stay hidden until they get there,
  // tap one, or turn on "Show all spoilers"
  const order = useMemo(() => r.toc.filter((t) => t.lv === 1).map((t) => t.id), [r.toc]);
  const sfKey = 'wm:sfo:' + guide.id;
  const [opened, setOpened] = useState<Set<string>>(() => new Set());
  const hidden = useMemo(() => {
    const h = new Set<string>();
    if (!spoilerFree || spoil) return h;
    const cur = order.findIndex((id) => (r.sec[id] || []).some((c) => !done.has(c)));
    if (cur < 0) return h;
    for (const id of order.slice(cur + 1)) if (!opened.has(id)) h.add(id);
    return h;
  }, [spoilerFree, spoil, order, r.sec, done, opened]);
  // contents entries under a hidden mission are hidden too
  const tocHidden = useMemo(() => {
    const m = new Set<string>();
    let top = '';
    for (const t of r.toc) {
      if (t.lv < 2) top = t.lv === 1 ? t.id : '';
      if (hidden.has(top)) m.add(t.id);
    }
    return m;
  }, [r.toc, hidden]);
  // a chapter ("# Chapter 1") counts the steps of every mission under it
  const chapSteps = useMemo(() => {
    const m: Record<string, string[]> = {};
    let ch = '';
    for (const t of r.toc) {
      if (t.lv === 0) m[(ch = t.id)] = [];
      else if (t.lv === 1 && ch) m[ch].push(...(r.sec[t.id] || []));
    }
    return m;
  }, [r.toc, r.sec]);
  const sfLabel = useCallback((id: string) => `${PART} ${order.indexOf(id) + 1}`, [order, PART]);
  const reveal = useCallback(
    (id: string) => {
      setOpened((o) => {
        const n = new Set(o).add(id);
        ls.set(sfKey, [...n]);
        return n;
      });
    },
    [sfKey],
  );
  useEffect(() => {
    if (!spoilerFree) return;
    const o = new Set(ls.get<string[]>(sfKey, []));
    // arriving from a link to one mission opens it
    const hash = decodeURIComponent(location.hash.slice(1));
    if (hash && order.includes(hash)) o.add(hash);
    // Browser-only storage can only be read after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOpened(o);
  }, [spoilerFree, sfKey, order]);
  useEffect(() => {
    const doc = docRef.current;
    const root = doc?.firstElementChild as HTMLElement | null;
    if (!doc || !root) return;
    let hide = false;
    for (const el of [...root.children] as HTMLElement[]) {
      if (el.tagName === 'H2' && order.includes(el.id)) {
        hide = hidden.has(el.id);
        el.classList.toggle('sfhide', hide);
        if (hide) {
          el.dataset.sfn = sfLabel(el.id);
          el.tabIndex = 0;
          el.setAttribute('role', 'button');
          el.setAttribute('aria-label', `${sfLabel(el.id)}, hidden to avoid spoilers. Show it`);
        } else if (el.dataset.sfn) {
          delete el.dataset.sfn;
          el.removeAttribute('tabindex');
          el.removeAttribute('role');
          el.removeAttribute('aria-label');
        }
        continue;
      }
      el.classList.toggle('sfgone', hide);
    }
    doc.classList.add('sfready');
    const open = (e: Event) => {
      const h = (e.target as HTMLElement).closest<HTMLElement>('h2.sfhide');
      if (!h || (e instanceof KeyboardEvent && e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      reveal(h.id);
    };
    doc.addEventListener('click', open);
    doc.addEventListener('keydown', open);
    return () => {
      doc.removeEventListener('click', open);
      doc.removeEventListener('keydown', open);
    };
  }, [hidden, order, r.html, sfLabel, reveal]);
  const pct = r.checks.length ? Math.round((doneCount / r.checks.length) * 100) : 0;

  // compendium: collected if ticked by hand, by a ticked step in another guide, or by a ticked step here
  const [doneElsewhere, setDoneElsewhere] = useState(() => new Set(comp.done.filter((d) => !d.startsWith(guide.id + '|'))));
  const hasEntry = useCallback(
    (key: string) => manual.has(key) || (comp.linked[key] || []).some((l) => (l.gid === guide.id ? done.has(l.cid) : doneElsewhere.has(l.gid + '|' + l.cid))),
    [manual, comp.linked, guide.id, done, doneElsewhere],
  );
  // trophies: the game's trophy list, ticked here or by a linked step
  const troSec = trophySection(comp);
  const trophies = useMemo(() => (troSec ? sortTrophies(troSec.entries) : []), [troSec]);
  const troKeys = useMemo(() => new Set(trophies.map((t) => t.key)), [trophies]);
  const [localTro, setLocalTro] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage, read after hydration
    if (!signedIn && trophies.length) setLocalTro(new Set(ls.get<string[]>(localTrophyKey(game.id), [])));
  }, [signedIn, trophies.length, game.id]);
  const hasTrophy = useCallback((key: string) => hasEntry(key) || localTro.has(key), [hasEntry, localTro]);
  const troCount = trophies.filter((t) => hasTrophy(t.key)).length;
  const troTotal = troSec?.totals[''] || trophies.length;
  const [troOpen, setTroOpen] = useState(false);
  // speedrun guides: the 100% tools (trophies, compendium, collectibles filter) are hidden
  const isRun = meta.type === 'speedrun';
  const showTro = trophies.length > 0 && !isRun && on('trophies');
  const [trickList, setTrickList] = useState(false);
  const [troShow, setTroShow] = useState<Set<string>>(() => new Set());
  async function toggleTrophy(key: string) {
    if (signedIn) return toggleDlgEntry(key);
    const on = !hasTrophy(key);
    const here = (comp.linked[key] || []).filter((l) => l.gid === guide.id).map((l) => l.cid);
    if (here.length) await persist(here, on);
    const n = new Set(localTro);
    if (on && !here.length) n.add(key);
    if (!on) n.delete(key);
    setLocalTro(n);
    ls.set(localTrophyKey(game.id), [...n]);
  }
  const entryKeys = Object.keys(comp.entries).filter((k) => !troKeys.has(k));
  const compCount = entryKeys.filter(hasEntry).length;
  // not signed in: items collected by hand in this browser, and steps ticked in this browser in other guides
  useEffect(() => {
    if (signedIn) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage, read after hydration
    setManual(new Set(ls.get<string[]>(localCompKey(game.id), [])));
    const els = new Set<string>();
    for (const links of Object.values(comp.linked)) for (const l of links) if (l.gid !== guide.id && ls.get<string[]>('wm:p:' + l.gid, []).includes(l.cid)) els.add(l.gid + '|' + l.cid);
    setDoneElsewhere(els);
  }, [signedIn, game.id, guide.id, comp.linked]);

  const pinFound = useCallback(
    (pid: string) => {
      const l = r.pinChecks[pid];
      return l?.length ? l.some((c) => done.has(c)) : ls.get<string[]>('wm:pins:' + guide.id, []).includes(pid);
    },
    [r.pinChecks, done, guide.id],
  );
  const pinFoundRef = useRef(pinFound);
  useLayoutEffect(() => {
    pinFoundRef.current = pinFound;
  }, [pinFound]);

  useEffect(() => {
    const root = docRef.current?.firstElementChild as HTMLElement | null;
    if (!root) return;
    root.classList.toggle('fsteps', filt.coll || Object.values(filt.tags).includes('only'));
    for (const inp of root.querySelectorAll<HTMLInputElement>('input[data-c]')) inp.closest('li')?.classList.toggle('fhide', filtOn && !shown(inp.dataset.c!));
    for (const ul of root.querySelectorAll<HTMLElement>('ul.checks')) ul.classList.toggle('fhide', filtOn && !ul.querySelector('li:not(.fhide)'));
    // headings with nothing left under them
    const kids = [...root.children] as HTMLElement[];
    kids.forEach((h, i) => {
      const m = h.tagName.match(/^H([2-4])$/);
      if (!m) return;
      let any = false;
      for (let j = i + 1; j < kids.length; j++) {
        const n = kids[j].tagName.match(/^H([2-4])$/);
        if (n && +n[1] <= +m[1]) break;
        if (kids[j].matches('ul.checks:not(.fhide), aside.warn') || kids[j].querySelector('ul.checks li:not(.fhide)')) {
          any = true;
          break;
        }
      }
      h.classList.toggle('fhide', filtOn && !any);
    });
  }, [filt, filtOn, shown, r.html]);

  const goNext = useCallback((smooth = true) => {
    const h = docRef.current?.querySelector('.chk.here');
    if (!h) return;
    let d = h.closest('details');
    while (d) {
      d.open = true;
      d = d.parentElement?.closest('details') || null;
    }
    setSheet('');
    h.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' });
  }, []);

  // --- missables: a reminder while the next step is in a mission that has one, a warning when the
  // reader moves on with steps left in such a mission, and a list of them all
  const secOf = useMemo(() => {
    const m: Record<string, string> = {};
    for (const [sid, ids] of Object.entries(r.sec)) for (const c of ids) m[c] = sid;
    return m;
  }, [r.sec]);
  const secName = useCallback((sid: string | null) => r.toc.find((t) => t.id === sid)?.text.replace(/[*|`]/g, '') || 'this part', [r.toc]);
  const missLeft = useCallback((sid: string | null, d: Set<string>) => (sid ? (r.sec[sid] || []).filter((c) => !d.has(c)).length : 0), [r.sec]);
  const missKey = 'wm:miss:' + guide.id;
  const [missSeen, setMissSeen] = useState<string[]>([]);
  const [missList, setMissList] = useState(false);
  const [skipped, setSkipped] = useState<{ sec: string; left: number; texts: string[] } | null>(null);
  const warnedSkip = useRef(new Set<string>());
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage
    setMissSeen(ls.get<string[]>(missKey, []));
  }, [missKey]);
  const curSec = nextId ? secOf[nextId] : null;
  const missNow = r.missables.find((m) => m.sec && m.sec === curSec && !missSeen.includes(m.id) && missLeft(m.sec, done) > 0);
  const jumpTo = useCallback((id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    let d = el.closest('details');
    while (d) {
      d.open = true;
      d = d.parentElement?.closest('details') || null;
    }
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.animate([{ outline: '3px solid #ff5a1f' }, { outline: '3px solid transparent' }], { duration: 2000 });
  }, []);
  // ticking a step further on, with steps left in an earlier mission that has a missable
  const checkSkipped = useCallback(
    (ticked: string) => {
      const order = r.toc.filter((t) => t.lv === 1).map((t) => t.id);
      const at = order.indexOf(secOf[ticked]);
      if (at < 1) return;
      const d = new Set(doneRef.current);
      d.add(ticked);
      for (const sid of order.slice(0, at)) {
        const ms = r.missables.filter((m) => m.sec === sid);
        const left = missLeft(sid, d);
        if (!ms.length || !left || warnedSkip.current.has(sid)) continue;
        warnedSkip.current.add(sid);
        setSkipped({ sec: sid, left, texts: ms.map((m) => m.text) });
        return;
      }
    },
    [r.toc, r.missables, secOf, missLeft],
  );

  // --- comments, corrections and confirmations on each step
  const [steps, setSteps] = useState<StepInfo>({ comments: {}, tally: {}, mine: {} });
  const [guideFix, setGuideFix] = useState(false);
  const [panel, setPanel] = useState<{ id: string; text: string; unverified: boolean } | null>(null);
  const [askPart, setAskPart] = useState<{ id: string; name: string } | null>(null);
  // "Questions" at the end of each part: readers ask, the writer answers (stored as comments on the part)
  useEffect(() => {
    const doc = docRef.current;
    if (!doc || !published) return;
    doc.querySelectorAll('.secask').forEach((x) => x.remove());
    const parts = r.toc.filter((t) => t.lv === 1);
    for (const t of parts) {
      const h: HTMLElement | null = doc.querySelector<HTMLElement>(`#${CSS.escape(t.id)}`);
      const box = h?.parentElement;
      if (!h || !box) continue;
      let end: Element | null = h.nextElementSibling;
      while (end && !/^H[12]$/.test(end.tagName)) end = end.nextElementSibling;
      const n = steps.comments[t.id] || 0;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'secask';
      b.dataset.part = t.id;
      b.dataset.name = t.text;
      b.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg> ${n ? `${n} question${n === 1 ? '' : 's'} about this ${PART.toLowerCase()}` : meta.isMine ? 'Questions from readers show up here' : `Stuck? Ask about this ${PART.toLowerCase()}`}`;
      box.insertBefore(b, end);
    }
  }, [steps, published, r.html, r.toc, meta.isMine, PART]);
  useEffect(() => {
    if (!published) return;
    loadStepInfo(guide.id, userId).then(setSteps);
  }, [guide.id, userId, published]);
  useEffect(() => {
    const doc = docRef.current;
    if (!doc || !published) return;
    doc.querySelectorAll<HTMLInputElement>('input[data-c]').forEach((c) => {
      const li = c.closest('li');
      if (!li) return;
      const id = c.dataset.c!;
      let b = li.querySelector<HTMLButtonElement>(':scope > .stepact');
      if (!b) {
        b = document.createElement('button');
        b.type = 'button';
        b.className = 'stepact';
        b.dataset.step = id;
        li.classList.add('has-act');
        li.appendChild(b);
      }
      const n = steps.comments[id] || 0;
      const t = steps.tally[id];
      const unv = !!li.querySelector('.unv');
      b.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg>${n ? `<b>${n}</b>` : ''}${unv && t ? `<i>✓${t.ups} ✗${t.downs}</i>` : ''}`;
      b.setAttribute('aria-label', `Comments${n ? ` (${n})` : ''}, confirm or suggest a correction`);
    });
  }, [steps, published, r.html]);

  // --- reflect state into the rendered guide
  useEffect(() => {
    const doc = docRef.current;
    if (!doc) return;
    doc.querySelectorAll<HTMLInputElement>('input[data-c]').forEach((c) => {
      c.checked = done.has(c.dataset.c!);
      c.closest('.chk')?.classList.toggle('here', c.dataset.c === nextId);
    });
    mapApi.current?.refresh();
  }, [done, nextId]);

  useEffect(() => {
    const doc = docRef.current;
    if (!doc) return;
    doc.classList.toggle('spoil-show', spoil);
    doc.querySelectorAll('details.spoil').forEach((d) => ((d as HTMLDetailsElement).open = spoil));
    if (!spoil) doc.querySelectorAll('.sp.on').forEach((s) => s.classList.remove('on'));
  }, [spoil]);

  // links can land on a step: #next (where this reader stopped) or #c-… (one step, e.g. from search)
  const jumped = useRef(false);
  useEffect(() => {
    if (jumped.current) return;
    const h = decodeURIComponent(location.hash.slice(1));
    if (h === 'next' && nextId) {
      jumped.current = true;
      setTimeout(() => goNext(false), 80);
    } else if (h.startsWith('c-')) {
      const c = docRef.current?.querySelector<HTMLElement>(`input[data-c="${CSS.escape(h)}"]`)?.closest<HTMLElement>('.chk');
      if (!c) return;
      jumped.current = true;
      let d = c.closest('details');
      while (d) {
        d.open = true;
        d = d.parentElement?.closest('details') || null;
      }
      setTimeout(() => {
        c.scrollIntoView({ block: 'center' });
        c.animate([{ background: 'color-mix(in srgb,#ff5a1f 30%,transparent)' }, { background: 'transparent' }], { duration: 2200 });
      }, 80);
    }
  }, [nextId, goNext]);

  // jump to where the reader stopped
  useEffect(() => {
    if (jumped.current || !follow || !done.size || !nextId) return;
    jumped.current = true;
    setTimeout(() => goNext(false), 80);
  }, [follow, done, nextId, goNext]);

  // --- events inside the guide
  useEffect(() => {
    const doc = docRef.current;
    if (!doc) return;
    const onChange = (e: Event) => {
      const c = e.target as HTMLInputElement;
      if (!c.matches('input[data-c]')) return;
      const id = c.dataset.c!;
      persist([id], c.checked);
      if (c.checked) checkSkipped(id);
      const ents = r.checkEntries[id];
      if (c.checked && ents?.length) {
        const tro = ents.filter((k) => troKeys.has(k));
        const rest = ents.filter((k) => !troKeys.has(k));
        toast([tro.length ? '🏆 Trophy: ' + tro.map((k) => comp.entries[k]?.name || k).join(', ') : '', rest.length ? 'Logged in the compendium: ' + rest.map((k) => comp.entries[k]?.name || k).join(', ') : ''].filter(Boolean).join(' · '));
      }
      if (c.checked && ls.get('wm:follow', true)) setTimeout(() => goNext(), 250);
    };
    const onClick = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      const pin = t.closest<HTMLElement>('.pinchip[data-pin]');
      if (pin) {
        e.preventDefault();
        if (!mapApi.current) {
          if (stepPins.some((p) => p.id === pin.dataset.pin)) setStepMap(pin.dataset.pin!);
          return;
        }
        if (matchMedia('(max-width:1099px)').matches) setSheet('map');
        requestAnimationFrame(() => mapApi.current?.select(pin.dataset.pin!));
        return;
      }
      const ask = t.closest<HTMLElement>('.secask[data-part]');
      if (ask) {
        e.preventDefault();
        setAskPart({ id: ask.dataset.part!, name: ask.dataset.name || PART });
        return;
      }
      const act = t.closest<HTMLElement>('.stepact[data-step]');
      if (act) {
        e.preventDefault();
        const li = act.closest('li');
        const id = act.dataset.step!;
        setPanel({ id, text: r.checkText[id] || li?.querySelector('.chk span')?.textContent || '', unverified: !!li?.querySelector('.unv') });
        return;
      }
      const ent = t.closest<HTMLElement>('.entchip[data-entry]');
      if (ent) {
        e.preventDefault();
        // the item's own page (its map spot, details, collected); it offers a way back here
        sessionStorage.setItem('wm:from-guide', guide.id);
        router.push(`/games/${game.id}/compendium/${ent.dataset.entry}?from=${guide.id}`);
        return;
      }
      const sp = t.closest('.sp');
      if (sp) sp.classList.toggle('on');
    };
    const onKey = (e: KeyboardEvent) => {
      const sp = (e.target as HTMLElement).closest('.sp');
      if (sp && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        sp.classList.toggle('on');
      }
    };
    doc.addEventListener('change', onChange);
    doc.addEventListener('click', onClick);
    doc.addEventListener('keydown', onKey);
    return () => {
      doc.removeEventListener('change', onChange);
      doc.removeEventListener('click', onClick);
      doc.removeEventListener('keydown', onKey);
    };
  }, [persist, r.checkEntries, r.checkText, comp.entries, toast, goNext, checkSkipped, stepPins, router, game.id, guide.id, troKeys, PART]);

  // --- map
  useEffect(() => {
    if (!hasMap || !mapEl.current) return;
    const api = mountMap(mapEl.current, guide, {
      isFound: (id) => pinFoundRef.current(id),
      toggleFound: (pid) => {
        const l = r.pinChecks[pid];
        const on = !pinFoundRef.current(pid);
        if (l?.length) persist(l, on);
        else {
          const cur = new Set(ls.get<string[]>('wm:pins:' + guide.id, []));
          if (on) cur.add(pid);
          else cur.delete(pid);
          ls.set('wm:pins:' + guide.id, [...cur]);
        }
      },
      onGo: (pid) => {
        const b = docRef.current?.querySelector<HTMLElement>(`.pinchip[data-pin="${CSS.escape(pid)}"]`);
        if (!b) return toast('No step links to this pin yet');
        setSheet('');
        b.scrollIntoView({ block: 'center', behavior: 'smooth' });
        (b.closest('.chk,p,li') || b).animate([{ background: 'color-mix(in srgb,#ff5a1f 30%,transparent)' }, { background: 'transparent' }], { duration: 1600 });
      },
    });
    mapApi.current = api;
    return () => {
      api.destroy();
      mapApi.current = null;
    };
  }, [hasMap, guide, r.pinChecks, persist, toast]);

  // --- splits timers. "Route follows splits": each split scrolls the guide to the part named like the next segment
  const [runFollow, setRunFollow] = useState(true);
  const runFollowRef = useRef(true);
  useEffect(() => {
    const v = ls.get<boolean>('wm:runfollow', true);
    runFollowRef.current = v;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only storage, read after hydration
    setRunFollow(v);
  }, []);
  useEffect(() => {
    const doc = docRef.current;
    if (!doc) return;
    const norm = (t: string) => t.toLowerCase().replace(/[*_`\[\]()]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    const heads = r.toc.map((t) => ({ id: t.id, n: norm(t.text) })).filter((t) => t.n);
    const onSegment = (_i: number, name: string | null) => {
      if (!runFollowRef.current || !name) return;
      const n = norm(name);
      if (!n) return;
      const h = heads.find((t) => t.n === n) || heads.find((t) => t.n.includes(n) || n.includes(t.n));
      const el = h && document.getElementById(h.id);
      if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
    };
    const apis = [...doc.querySelectorAll<HTMLElement>('.splits')].map((el) =>
      mountSplits(el, r.splits[+el.dataset.s!], guide.id + ':' + el.dataset.s, toast, (a) => (activeSplit.current = a), { game: game.name, onSegment }),
    );
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || !activeSplit.current || (e.target as HTMLElement).closest('input,textarea,select,button,[contenteditable]')) return;
      e.preventDefault();
      activeSplit.current.split();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      apis.forEach((a) => a.destroy());
      document.removeEventListener('keydown', onKey);
    };
  }, [r.splits, r.toc, guide.id, game.name, toast]);

  // --- phones: the mission you are in (slim bar under the header) and "continue where you left off"
  const [pastHead, setPastHead] = useState(false);
  const [resume, setResume] = useState(true);
  useEffect(() => {
    const onS = () => {
      const past = (docRef.current?.getBoundingClientRect().top ?? 1e9) < 70;
      setPastHead(past);
      if (past) setResume(false); // offered only on arrival
    };
    onS();
    addEventListener('scroll', onS, { passive: true });
    return () => removeEventListener('scroll', onS);
  }, []);
  const curMission = useMemo(() => {
    let m: (typeof r.toc)[number] | null = null;
    for (const t of r.toc) {
      if (t.lv === 1) m = t;
      if (t.id === activeSec) break;
    }
    return m;
  }, [r, activeSec]);

  // --- desktop side panel (wide screens, guides on the game map): where you are and what's left here
  const sideOn = !hasMap && !isRun && r.checks.length > 0 && on('side');
  const side = useMemo(() => {
    if (!sideOn) return null;
    const ids = curMission ? r.sec[curMission.id] || [] : [];
    const left = ids.filter((c) => !done.has(c));
    const items = left
      .flatMap((c) => (r.checkEntries[c] || []).map((k) => ({ c, k, e: comp.entries[k] })))
      .filter((x) => x.e)
      .filter((x, i, a) => a.findIndex((y) => y.k === x.k) === i);
    const at = curMission ? order.indexOf(curMission.id) : 0;
    // a missable in a part with no steps of its own (a heads-up box) counts until you scroll past it
    const miss = r.missables.find((m) => m.sec && order.indexOf(m.sec) >= at && (!(r.sec[m.sec] || []).length || missLeft(m.sec, done) > 0)) || null;
    return { ids, left, items, miss };
  }, [sideOn, curMission, r.sec, r.checkEntries, r.missables, comp.entries, done, order, missLeft]);
  const jumpStep = useCallback((c: string) => {
    const el = docRef.current?.querySelector<HTMLElement>(`[data-c="${c}"]`)?.closest<HTMLElement>('.chk');
    if (!el) return;
    let d = el.closest('details');
    while (d) {
      d.open = true;
      d = d.parentElement?.closest('details') || null;
    }
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.animate([{ outline: '3px solid #ff5a1f' }, { outline: '3px solid transparent' }], { duration: 2000 });
  }, []);

  // --- contents highlight
  useEffect(() => {
    const heads = r.toc.map((t) => document.getElementById(t.id)).filter(Boolean) as HTMLElement[];
    const onS = () => {
      let cur = heads[0];
      for (const h of heads) if (h.getBoundingClientRect().top < 140) cur = h;
      if (cur) setActiveSec(cur.id);
    };
    onS();
    addEventListener('scroll', onS, { passive: true });
    return () => removeEventListener('scroll', onS);
  }, [r.toc]);

  async function toggleDlgEntry(key: string) {
    const on = !hasEntry(key);
    const here = (comp.linked[key] || []).filter((l) => l.gid === guide.id).map((l) => l.cid);
    try {
      if (signedIn) await toggleEntry(supabaseBrowser(), comp, key, on);
      else toggleLocal(game.id, comp, key, on);
      if (here.length) {
        const next = new Set(doneRef.current);
        here.forEach((c) => (on ? next.add(c) : next.delete(c)));
        setDone(next);
      }
      setManual((m) => {
        const n = new Set(m);
        if (on && !(comp.linked[key] || []).length) n.add(key);
        if (!on) n.delete(key);
        return n;
      });
      const elsewhere = (comp.linked[key] || []).filter((l) => l.gid !== guide.id).map((l) => l.gid + '|' + l.cid);
      setDoneElsewhere((d) => {
        const n = new Set(d);
        elsewhere.forEach((x) => (on ? n.add(x) : n.delete(x)));
        return n;
      });
    } catch (e) {
      toast('Could not save: ' + (e as Error).message);
    }
  }

  async function toggleLike() {
    if (!signedIn) return router.push(`/login?next=/guides/${guide.id}`);
    const on = !liked;
    setLiked(on);
    setLikes((n) => n + (on ? 1 : -1));
    const sb = supabaseBrowser();
    const { error } = on ? await sb.from('guide_votes').insert({ guide_id: guide.id }) : await sb.from('guide_votes').delete().eq('guide_id', guide.id);
    if (error) {
      setLiked(!on);
      setLikes((n) => n + (on ? -1 : 1));
      return toast('Could not save your vote');
    }
    toast(on ? 'Thanks: helpful guides rank higher' : 'Vote removed');
  }

  async function clearTicks() {
    setDone(new Set());
    if (!signedIn) ls.del(localKey);
    else await supabaseBrowser().from('guide_progress').delete().eq('guide_id', guide.id);
    toast('Your ticks for this guide were cleared');
  }

  const T = TYPES[meta.type];
  const likeLabel = (
    <>
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden="true">
        <path d="M7 11v9H4v-9zM7 11l4-8c1.7 0 2.6 1.2 2.3 2.8L12.8 9H19a2 2 0 012 2.3l-1.2 7A2 2 0 0117.8 20H7" />
      </svg>
      {liked ? 'You found this helpful' : 'Helpful'} · {likes}
    </>
  );

  return (
    <>
      {/* share cards are for checklist progress: 100% and other guides, not speedruns (those have splits) */}
      {published && !isRun ? <ProgressMilestone guideId={guide.id} path={guidePath(guide)} title={guide.title} pct={pct} trophies={troCount} /> : null}
      <section className={`ghead${side ? ' withside' : ''}`}>
        <div className="wrap">
          <div className="crumb">
            <Link href="/">Browse</Link> / <Link href={`/games/${game.id}`}>{game.name}</Link>
          </div>
          <h1>{guide.title}</h1>
          <div className="row gmeta">
            <span className="badge" style={{ ['--c' as string]: T.c }}>
              {T.label}
            </span>
            <span>
              by{' '}
              {meta.authorId ? (
                <Link className="authlink" href={`/u/${encodeURIComponent(meta.author)}`}>
                  {meta.author}
                </Link>
              ) : (
                <b style={{ color: 'var(--ink)' }}>{meta.author}</b>
              )}
            </span>
            {meta.authorId && published ? <FollowButton authorId={meta.authorId} name={meta.author} userId={userId} /> : null}
            <span title={`Version ${meta.version}`}>Updated {fmtDate(meta.updated_at)}</span>
          </div>
          {r.checks.length ? (
            <div className="gprog">
              <div className="prog">
                <div className="bar">
                  <b style={{ width: pct + '%' }} />
                </div>
                <span>
                  {doneCount}/{r.checks.length} · {pct}%
                </span>
              </div>
              {nextId ? (
                <button type="button" className="gnext" onClick={() => goNext()}>
                  <small>Next step</small>
                  <span>{r.checkText[nextId]}</span>
                  <b aria-hidden="true">→</b>
                </button>
              ) : (
                <p className="gnext done">
                  <b>All {r.checks.length} steps done.</b> Nice work.
                </p>
              )}
            </div>
          ) : null}
          {!signedIn && doneCount > 0 ? (
            <p className="note gsign">
              Ticks are saved in this browser. <Link href={`/login?next=/guides/${guide.id}`}>Sign in</Link> to keep them everywhere.
            </p>
          ) : null}
          {since ? (
            <div className="since" role="note">
              <div className="since-h">
                <b>{since.ids.length ? `Updated since you last read` : `New from ${meta.author}`}</b>
                <button type="button" className="linkbtn" onClick={() => setSince(null)} aria-label="Dismiss">
                  ×
                </button>
              </div>
              {since.news ? (
                <p>
                  📣 {since.news.note} <span className="mute small">{fmtDate(since.news.created_at)}</span>
                </p>
              ) : null}
              {since.ids.length ? (
                <div className="since-l">
                  {since.ids.slice(0, 6).map((id) => {
                    const t = r.toc.find((x) => x.id === id);
                    const hid = tocHidden.has(id);
                    return (
                      <button key={id} type="button" className="chip sm" onClick={() => jumpTo(id)}>
                        {hid ? 'A part you haven’t reached' : t?.text || 'A part'}
                      </button>
                    );
                  })}
                  {since.ids.length > 6 ? <span className="mute small">and {since.ids.length - 6} more, marked “Updated” below</span> : null}
                </div>
              ) : null}
            </div>
          ) : null}
          <div className="tools">
            {guidePins.length && on('map') ? (
              <button type="button" className={`btn sm${side ? ' dupside' : ''}`} onClick={() => setStepMap('')}>
                📍 Map · {guidePins.length}
              </button>
            ) : null}
            {r.checks.length && on('filter') ? (
              <button type="button" className="btn sm" aria-pressed={showFilt || filtOn} aria-expanded={showFilt} onClick={() => setShowFilt(!showFilt)}>
                ⚲ Filter{filtOn ? ` · ${shownCount}/${r.checks.length}` : ''}
              </button>
            ) : null}
            {r.tricks.length ? (
              <button type="button" className="btn sm" onClick={() => setTrickList(true)}>
                ⚡ Tricks · {r.tricks.length}
              </button>
            ) : null}
            {r.missables.length && on('missables') ? (
              <button type="button" className="btn sm missbtn" onClick={() => setMissList(true)}>
                ⚠ Missables · {r.missables.length}
              </button>
            ) : null}
            {showTro ? (
              <button type="button" className={`btn sm${side ? ' dupside' : ''}`} onClick={() => setTroOpen(true)}>
                🏆 Trophies · {troCount}/{troTotal}
              </button>
            ) : null}
            {entryKeys.length && !isRun && on('compendium') ? (
              <Link className={`btn sm${side ? ' dupside' : ''}`} href={`/games/${game.id}/compendium`}>
                <span dangerouslySetInnerHTML={{ __html: BOOKSM }} /> Compendium {`${compCount}/${entryKeys.length}`}
              </Link>
            ) : null}
            <button type="button" className="btn sm" aria-expanded={showMore} onClick={() => setShowMore(!showMore)}>
              {showMore ? 'Less' : 'More'} <span aria-hidden="true">{showMore ? '▴' : '▾'}</span>
            </button>
          </div>
          {showMore ? (
            <div className="tools moretools">
              {r.toc.filter((t) => t.lv === 1).length > 1 && on('upto') ? (
                <button type="button" className="btn sm" onClick={() => setUpTo(true)} title={`Tick every step up to a ${PART.toLowerCase()} you have already finished`}>
                  ✓ I&apos;ve done up to…
                </button>
              ) : null}
              {meta.isMine ? (
                <Link className="btn sm" href={`/write?edit=${guide.id}`}>
                  Edit in the full editor
                </Link>
              ) : null}
              {r.checks.length ? (
                <button
                  type="button"
                  className="btn sm"
                  aria-pressed={follow}
                  title="Scroll to the next step each time you tick one"
                  onClick={() => {
                    const f = !follow;
                    setFollow(f);
                    ls.set('wm:follow', f);
                    if (f) goNext();
                  }}
                >
                  Follow along: {follow ? 'on' : 'off'}
                </button>
              ) : null}
              <button
                type="button"
                className="btn sm"
                onClick={() => {
                  setSpoil(!spoil);
                  ls.set('wm:spoil', spoil ? 'hide' : 'show');
                }}
              >
                {spoil ? 'Hide spoilers' : 'Show all spoilers'}
              </button>
              <button type="button" className="btn sm" aria-pressed={liked} onClick={toggleLike}>
                {likeLabel}
              </button>
              {published ? <ShareButton className="btn sm" title={guide.title} path={guidePath(guide)} /> : null}
              {published && doneCount > 0 ? (
                <ShareButton className="btn sm" label="Share my progress" title={pct >= 100 ? `I finished ${guide.title} 100%` : `I’m ${pct}% through ${guide.title}`} path={`${guidePath(guide)}?p=${pct}${troCount ? `&t=${troCount}` : ''}`} />
              ) : null}
              {published ? <EmbedButton className="btn sm" path={`/embed/guide/${guide.id}`} height={240} what={guide.title} /> : null}
              <button type="button" className="btn sm hide-s" onClick={() => print()}>
                ⎙ Print / PDF
              </button>
              {r.splits.length && r.toc.length ? (
                <button
                  type="button"
                  className="btn sm"
                  aria-pressed={runFollow}
                  title="Each time you split, scroll to the part of the guide named like the next segment"
                  onClick={() => {
                    const v = !runFollow;
                    setRunFollow(v);
                    runFollowRef.current = v;
                    ls.set('wm:runfollow', v);
                  }}
                >
                  Route follows splits: {runFollow ? 'on' : 'off'}
                </button>
              ) : null}
              {r.checks.length ? (
                <button type="button" className="btn sm" onClick={clearTicks}>
                  Clear my ticks
                </button>
              ) : null}
              {!meta.isMine && published ? (
                <button type="button" className="btn sm" onClick={() => setGuideFix(true)}>
                  Suggest a correction
                </button>
              ) : null}
            </div>
          ) : null}
          {showFilt ? (
            <div className="filters" role="group" aria-label="Filter the steps">
              {isRun ? null : (
                <button type="button" className="chip" aria-pressed={filt.coll} onClick={() => setF({ ...filt, coll: !filt.coll })}>
                  Collectibles only
                </button>
              )}
              <button type="button" className="chip" aria-pressed={filt.hideDone} onClick={() => setF({ ...filt, hideDone: !filt.hideDone })}>
                Hide done steps
              </button>
              {r.tags.map((t) => {
                const how = filt.tags[t];
                const next: Record<string, 'only' | 'hide'> = { ...filt.tags };
                if (!how) next[t] = 'only';
                else if (how === 'only') next[t] = 'hide';
                else delete next[t];
                return (
                  <button key={t} type="button" className="chip" aria-pressed={!!how} onClick={() => setF({ ...filt, tags: next })} title={`${r.legend.find((k) => k.tag === t)?.text ?? t}. Tap to switch: only these steps, hide these steps, all steps`}>
                    {how === 'only' ? `${t} only` : how === 'hide' ? `Hide ${t}` : t}
                  </button>
                );
              })}
              {filtOn ? (
                <button type="button" className="linkbtn" onClick={() => setF(NO_FILT)}>
                  Show everything
                </button>
              ) : null}
              <span className="mute small">{filtOn ? `${shownCount} of ${r.checks.length} steps shown` : r.tags.length ? 'Tags: tap once for only, twice to hide.' : ''}</span>
              {r.legend.length ? (
                <dl className="keylist">
                  {r.legend.map((k) => (
                    <div key={k.mark}>
                      <dt>{k.mark}</dt>
                      <dd>{k.text}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </div>
          ) : null}
        </div>
      </section>

      <div className={`reader ${hasMap ? 'hasmap' : side ? 'hasside' : ''}`}>
        <nav className={`toc ${sheet === 'toc' ? 'open' : ''}`} aria-label="Contents">
          <h2>Contents</h2>
          {r.toc.map((t) => {
            const ids = t.lv === 1 ? r.sec[t.id] || [] : t.lv === 0 ? chapSteps[t.id] || [] : [];
            const d = ids.filter((c) => done.has(c)).length;
            if (tocHidden.has(t.id) && t.lv !== 1) return null;
            const hid = tocHidden.has(t.id);
            return (
              <button
                key={t.id}
                type="button"
                className={`${t.lv === 2 ? 'l2' : t.lv === 0 ? 'l0' : ''} ${activeSec === t.id ? 'on' : ''}`}
                onClick={() => {
                  setSheet('');
                  document.getElementById(t.id)?.scrollIntoView({ behavior: 'smooth' });
                }}
              >
                <span className={hid ? 'sftoc' : ''}>{hid ? `${sfLabel(t.id)} · hidden` : t.text}</span>
                {ids.length ? <small className={d === ids.length ? 'done' : ''}>{`${d}/${ids.length}`}</small> : null}
              </button>
            );
          })}
        </nav>
        <article className={`doc${spoilerFree ? ' sf' : ''}`} ref={docRef}>
          <div dangerouslySetInnerHTML={{ __html: r.html }} />
          <div className="endlike">
            <b>Was this guide helpful?</b>
            <button type="button" className="btn" aria-pressed={liked} onClick={toggleLike}>
              {likeLabel}
            </button>
          </div>
          {tipUrl && !meta.isMine ? (
            <div className="endtip">
              <span>
                <b>Did this guide save you time?</b> {meta.author} writes it for free.
              </span>
              <a className="btn pri" href={tipUrl} target="_blank" rel="noopener noreferrer nofollow">
                ☕ Support {meta.author} on {tipSite(tipUrl)}
              </a>
            </div>
          ) : null}
        </article>
        {side ? (
          <aside className="rside" aria-label="Your progress">
            <div className="rs-box">
              <div className="rs-h">
                <b>Progress</b>
                <span>
                  {doneCount}/{r.checks.length} · {pct}%
                </span>
              </div>
              <div className="bar">
                <b style={{ width: pct + '%' }} />
              </div>
              {nextId ? (
                <button type="button" className="rs-next" onClick={() => goNext()}>
                  <small>Next step</small>
                  <span>{r.checkText[nextId]}</span>
                </button>
              ) : (
                <p className="mute small">All steps done. Nice work.</p>
              )}
            </div>
            {curMission ? (
              <div className="rs-box">
                <div className="rs-h">
                  <b>{tocHidden.has(curMission.id) ? sfLabel(curMission.id) : curMission.text.replace(/[*|`]/g, '')}</b>
                  {side.ids.length ? <span className={side.left.length ? '' : 'done'}>{`${side.ids.length - side.left.length}/${side.ids.length}`}</span> : null}
                </div>
                {side.items.length ? (
                  <>
                    <small className="mute">Still to collect here</small>
                    <ul className="rs-items">
                      {side.items.slice(0, 10).map((x) => (
                        <li key={x.k}>
                          <button type="button" onClick={() => jumpStep(x.c)} style={{ ['--pc' as string]: x.e.color }}>
                            <i aria-hidden="true" />
                            {x.e.name}
                            {x.e.count ? <small>{x.e.count}</small> : null}
                          </button>
                        </li>
                      ))}
                    </ul>
                    {side.items.length > 10 ? <small className="mute">and {side.items.length - 10} more</small> : null}
                  </>
                ) : side.ids.length ? (
                  <small className="mute">{side.left.length ? `${side.left.length} step${side.left.length === 1 ? '' : 's'} left, nothing to collect` : 'Everything here is done.'}</small>
                ) : (
                  <small className="mute">No steps in this part.</small>
                )}
              </div>
            ) : null}
            {side.miss && on('missables') ? (
              <button type="button" className="rs-box rs-miss" onClick={() => jumpTo(side.miss!.id)}>
                <b>⚠ Missable ahead</b>
                <span>{side.miss.text}</span>
                <small className="mute">In {tocHidden.has(side.miss.sec!) ? sfLabel(side.miss.sec!) : secName(side.miss.sec)}</small>
              </button>
            ) : null}
            <div className="rs-links">
              {guidePins.length && on('map') ? (
                <button type="button" className="btn sm" onClick={() => setStepMap('')}>
                  📍 Map · {guidePins.length}
                </button>
              ) : null}
              {showTro ? (
                <button type="button" className="btn sm" onClick={() => setTroOpen(true)}>
                  🏆 {troCount}/{troTotal}
                </button>
              ) : null}
              {entryKeys.length && !isRun && on('compendium') ? (
                <Link className="btn sm" href={`/games/${game.id}/compendium`}>
                  <span dangerouslySetInnerHTML={{ __html: BOOKSM }} /> Compendium {`${compCount}/${entryKeys.length}`}
                </Link>
              ) : null}
            </div>
          </aside>
        ) : null}
        {hasMap ? (
          <aside className={`mapside ${sheet === 'map' ? 'open' : ''}`} aria-label="Map">
            <div className="shead">
              <h2>Map</h2>
              <button type="button" className="btn sm x" onClick={() => setSheet('')}>
                Close
              </button>
            </div>
            <div ref={mapEl} style={{ flex: 1, minHeight: 0, display: 'flex' }} />
          </aside>
        ) : null}
      </div>

      {curMission && pastHead ? (
        <button type="button" className="mstrip" onClick={() => setSheet('toc')} aria-label="Open contents">
          {(() => {
            const ids = r.sec[curMission.id] || [];
            const d = ids.filter((c) => done.has(c)).length;
            return (
              <>
                <span>{tocHidden.has(curMission.id) ? sfLabel(curMission.id) : curMission.text.replace(/[*|`]/g, '')}</span>
                {ids.length ? <small>{`${d}/${ids.length}`}</small> : null}
                <i style={{ width: ids.length ? `${(d / ids.length) * 100}%` : 0 }} />
              </>
            );
          })()}
        </button>
      ) : null}
      {resume && !follow && doneCount > 0 && nextId && !pastHead ? (
        <button
          type="button"
          className="resume"
          onClick={() => {
            setResume(false);
            goNext();
          }}
        >
          <b>▶ Continue where you left off</b>
          <small>{r.checkText[nextId]}</small>
        </button>
      ) : null}
      <div className="fab">
        <button type="button" className="tocb" onClick={() => setSheet('toc')}>
          Contents
        </button>
        {nextId ? (
          <button type="button" onClick={() => goNext()}>
            Next step
          </button>
        ) : null}
        {hasMap ? (
          <button type="button" onClick={() => setSheet('map')}>
            Map
          </button>
        ) : null}
        {showTro ? (
          <button type="button" onClick={() => setTroOpen(true)} aria-label={`Trophies, ${troCount} of ${troTotal}`}>
            🏆 {troCount}/{troTotal}
          </button>
        ) : null}
        <button type="button" onClick={() => setSpoil(!spoil)}>
          {spoil ? 'Hide spoilers' : 'Spoilers'}
        </button>
      </div>
      <div className={`scrim ${sheet ? 'on' : ''}`} onClick={() => setSheet('')} />

      {missNow && !sheet && !panel ? (
        <div className="missalert" role="status">
          <span>
            <b>⚠ Missable in {secName(missNow.sec)}</b>
            {missNow.text}
          </span>
          <span className="missalert-b">
            <button type="button" className="btn sm" onClick={() => jumpTo(missNow.id)}>
              Show
            </button>
            <button
              type="button"
              className="btn sm"
              onClick={() => {
                const v = [...missSeen, missNow.id];
                setMissSeen(v);
                ls.set(missKey, v);
              }}
            >
              Got it
            </button>
          </span>
        </div>
      ) : null}
      {skipped ? (
        <div className="edmodal" role="alertdialog" aria-modal="true" aria-label="Steps left before a missable" onClick={(e) => e.target === e.currentTarget && setSkipped(null)}>
          <div className="edbox steppanel">
            <div className="sheet-h">
              <b>⚠ Before you move on</b>
            </div>
            <p>
              You still have <b>{skipped.left}</b> step{skipped.left === 1 ? '' : 's'} left in <b>{secName(skipped.sec)}</b>, and it has something missable:
            </p>
            <ul className="misslist-t">
              {skipped.texts.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
            <div className="cmtform-b">
              <button type="button" className="btn" onClick={() => setSkipped(null)}>
                Carry on
              </button>
              <button
                type="button"
                className="btn pri"
                onClick={() => {
                  const first = (r.sec[skipped.sec] || []).find((c) => !done.has(c));
                  setSkipped(null);
                  const el = first && docRef.current?.querySelector<HTMLElement>(`input[data-c="${CSS.escape(first)}"]`)?.closest<HTMLElement>('.chk');
                  if (el) setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
                }}
              >
                Show what’s left
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {stepMap !== null && gameMap ? (
        <StepMap
          map={gameMap}
          pins={guidePins}
          title={`On the map · ${guidePins.length}`}
          focus={stepMap || null}
          isFound={(id) => (id.startsWith('e:') ? hasEntry(id.slice(2)) : pinFound(id))}
          toggleFound={(id) => {
            if (id.startsWith('e:')) return void toggleDlgEntry(id.slice(2));
            const l = r.pinChecks[id];
            if (l?.length) persist(l, !pinFound(id));
          }}
          onClose={() => setStepMap(null)}
        />
      ) : null}
      {upTo ? (
        <div className="edmodal" role="dialog" aria-modal="true" aria-label={`Tick steps up to a ${PART.toLowerCase()}`} onClick={(e) => e.target === e.currentTarget && setUpTo(false)}>
          <div className="edbox steppanel">
            <div className="sheet-h">
              <b>I&apos;ve finished up to…</b>
              <button type="button" className="x" onClick={() => setUpTo(false)} aria-label="Close">
                ×
              </button>
            </div>
            <p className="mute small" style={{ margin: 0 }}>
              Pick the last {PART.toLowerCase()} you have finished. Every step up to the end of it gets ticked; steps after it stay as they are.
            </p>
            <ul className="misslist">
              {r.toc
                .filter((t) => t.lv === 1)
                .map((t, i, secs) => {
                  // every step in reading order up to the last one of this part (intro steps included)
                  const last = Math.max(-1, ...secs.slice(0, i + 1).flatMap((x) => (r.sec[x.id] || []).map((c) => r.checks.indexOf(c))));
                  const ids = r.checks.slice(0, last + 1);
                  const todo = ids.filter((c) => !done.has(c));
                  const own = r.sec[t.id] || [];
                  return (
                    <li key={t.id} className={own.length && own.every((c) => done.has(c)) ? 'ok' : ''}>
                      <button
                        type="button"
                        onClick={() => {
                          if (!todo.length) return toast('Already all ticked');
                          if (!confirm(`Tick ${todo.length} step${todo.length === 1 ? '' : 's'} up to the end of “${hidden.has(t.id) ? `${PART} ${i + 1}` : t.text}”?`)) return;
                          persist(todo, true);
                          setUpTo(false);
                          toast(`${todo.length} steps ticked`);
                          setTimeout(() => goNext(), 120);
                        }}
                      >
                        <small>Part {i + 1}</small>
                        <span>{hidden.has(t.id) ? 'Name hidden (spoiler-free)' : t.text}</span>
                        <em>{todo.length ? `ticks ${todo.length} step${todo.length === 1 ? '' : 's'}` : '✓ done'}</em>
                      </button>
                    </li>
                  );
                })}
            </ul>
          </div>
        </div>
      ) : null}
      {troOpen ? (
        <div className="edmodal" role="dialog" aria-modal="true" aria-label="Trophies" onClick={(e) => e.target === e.currentTarget && setTroOpen(false)}>
          <div className="edbox steppanel trosheet">
            <div className="sheet-h">
              <b>
                🏆 Trophies · {troCount}/{troTotal}
              </b>
              <button type="button" className="x" onClick={() => setTroOpen(false)} aria-label="Close">
                ×
              </button>
            </div>
            <ul className="tlist">
              {trophies.map((t) => {
                const on = hasTrophy(t.key);
                const hide = t.secret && !on && !troShow.has(t.key);
                const here = (comp.linked[t.key] || []).find((l) => l.gid === guide.id);
                return (
                  <li key={t.key} className={`trow${on ? ' on' : ''}`}>
                    <label className="tcheck">
                      <input type="checkbox" checked={on} onChange={() => toggleTrophy(t.key)} aria-label={`${hide ? 'Hidden trophy' : t.name}: earned`} />
                    </label>
                    <span className={`tgrade ${t.grade || 'bronze'}`} title={GRADE_LABEL[t.grade || 'bronze']}>
                      🏆
                    </span>
                    <div className="tbody">
                      {hide ? (
                        <button type="button" className="tsecret" onClick={() => setTroShow(new Set(troShow).add(t.key))}>
                          <b>Hidden trophy</b>
                          <span>Tap to show it (story spoiler)</span>
                        </button>
                      ) : (
                        <>
                          <b className="tname">
                            {t.name}
                            {t.missable ? <em className="tmiss">⚠ Missable</em> : null}
                          </b>
                          {t.note ? <span className="tdesc">{t.note}</span> : null}
                          {t.location ? <span className="ttip">💡 {t.location}</span> : null}
                          {here ? (
                            <button
                              type="button"
                              className="linkbtn tsteps"
                              onClick={() => {
                                setTroOpen(false);
                                setTimeout(() => jumpTo(here.cid), 50);
                              }}
                            >
                              Go to the step: {here.text}
                            </button>
                          ) : null}
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            <Link className="small" href={`/games/${game.id}/trophies`}>
              Open the full trophy list
            </Link>
          </div>
        </div>
      ) : null}
      {missList ? (
        <div className="edmodal" role="dialog" aria-modal="true" aria-label="Missables in this guide" onClick={(e) => e.target === e.currentTarget && setMissList(false)}>
          <div className="edbox steppanel">
            <div className="sheet-h">
              <b>Missables · {r.missables.length}</b>
              <button type="button" className="x" onClick={() => setMissList(false)} aria-label="Close">
                ×
              </button>
            </div>
            <ul className="misslist">
              {r.missables.map((m) => {
                const left = missLeft(m.sec, done);
                return (
                  <li key={m.id} className={m.sec && !left ? 'ok' : ''}>
                    <button
                      type="button"
                      onClick={() => {
                        setMissList(false);
                        setTimeout(() => jumpTo(m.id), 50);
                      }}
                    >
                      <small>{m.sec ? secName(m.sec) : 'Before you start'}</small>
                      <span>{m.text}</span>
                      <em>{!m.sec ? '' : left ? `${left} step${left === 1 ? '' : 's'} left in this part` : '✓ All steps done'}</em>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      ) : null}
      {trickList ? (
        <div className="edmodal" role="dialog" aria-modal="true" aria-label="Tricks in this route" onClick={(e) => e.target === e.currentTarget && setTrickList(false)}>
          <div className="edbox steppanel">
            <div className="sheet-h">
              <b>Tricks · {r.tricks.length}</b>
              <button type="button" className="x" onClick={() => setTrickList(false)} aria-label="Close">
                ×
              </button>
            </div>
            <ul className="misslist tricklist">
              {r.tricks.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setTrickList(false);
                      setTimeout(() => jumpTo(t.id), 50);
                    }}
                  >
                    <small>{t.sec ? secName(t.sec) : 'Before you start'}</small>
                    <span>{t.name}</span>
                    {t.level ? <em className={`tlv ${t.level}`}>{TRICK_LEVELS[t.level]}</em> : null}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
      {guideFix ? (
        <GuideFix guideId={guide.id} userId={userId} login={`/login?next=${encodeURIComponent(`/guides/${guide.id}`)}`} forkHref={`/write?fork=${guide.id}`} onClose={() => setGuideFix(false)} />
      ) : null}
      {askPart ? (
        <QuestionsPanel
          guideId={guide.id}
          partId={askPart.id}
          partName={askPart.name}
          userId={userId}
          authorId={meta.authorId}
          isAuthor={meta.isMine}
          login={`/login?next=${encodeURIComponent(`/guides/${guide.id}#${askPart.id}`)}`}
          onClose={() => setAskPart(null)}
          onCount={(n) => setSteps((s) => ({ ...s, comments: { ...s.comments, [askPart.id]: n } }))}
        />
      ) : null}
      {panel ? (
        <StepPanel
          guideId={guide.id}
          checkId={panel.id}
          text={panel.text}
          unverified={panel.unverified}
          userId={userId}
          isAuthor={meta.isMine}
          tally={steps.tally[panel.id] || { ups: 0, downs: 0 }}
          mine={steps.mine[panel.id] || 0}
          login={`/login?next=${encodeURIComponent(`/guides/${guide.id}#${panel.id}`)}`}
          onClose={() => setPanel(null)}
          onChange={(p) =>
            setSteps((s) => ({
              comments: p.comments !== undefined ? { ...s.comments, [panel.id]: p.comments } : s.comments,
              tally: p.tally ? { ...s.tally, [panel.id]: p.tally } : s.tally,
              mine: p.mine !== undefined ? { ...s.mine, [panel.id]: p.mine as 1 | -1 } : s.mine,
            }))
          }
        />
      ) : null}
      <div className={`toast ${toastMsg ? 'show' : ''}`} role="status" aria-live="polite">
        {toastMsg}
      </div>
    </>
  );
}

type Filt = { coll: boolean; hideDone: boolean; tags: Record<string, 'only' | 'hide'> };
const NO_FILT: Filt = { coll: false, hideDone: false, tags: {} };
