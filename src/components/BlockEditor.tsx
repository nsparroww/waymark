'use client';
/* eslint-disable @next/next/no-img-element -- pictures are the writer's own uploads */
// Writing without codes: the guide as a list of blocks (parts, steps, text, tips, boxes, pictures).
// Each block is edited in place and "+" adds a new one. Underneath it is the same plain-text guide
// the Text view shows, so writers can switch between the two at any time.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { fromEditable, splitBlocks, toEditable, type Editable } from '@/lib/blocks';
import { mediaUrl } from '@/lib/media';
import type { GuideType } from '@/lib/types';

type B = Editable & { id: number };
let seq = 0;

/** Blocks from guide text; lines of one paragraph stay together. */
function parse(body: string): B[] {
  const raw = splitBlocks(body);
  const merged: { start: number; end: number; raw: string; kind: Editable['kind'] }[] = [];
  for (const b of raw) {
    const prev = merged[merged.length - 1];
    if (prev && prev.kind === 'text' && b.kind === 'text' && b.start === prev.end) {
      prev.raw += '\n' + b.raw;
      prev.end = b.end;
    } else merged.push({ ...b });
  }
  return merged.map((b) => {
    const e = toEditable(b);
    // a step with links or tags keeps them where the writer put them (they show as written)
    if (e.kind === 'step' && (e.entries.length || e.pins?.length || e.tags?.length)) {
      const t = b.raw.trim().replace(/^[-*] \[( |x)\]\s*/i, '');
      Object.assign(e, { entries: [], pins: [], tags: [], unverified: /^\?\s/.test(t), text: t.replace(/^\?\s+/, '') });
    }
    return { ...e, id: ++seq };
  });
}

/** Guide text from blocks; empty blocks are left out, paragraphs get a blank line around them. */
function serialize(list: B[]): string {
  const parts: { kind: string; s: string }[] = [];
  for (const b of list) {
    if (b.kind !== 'photo' && b.kind !== 'warn' && !b.text.trim() && !(b.kind === 'step' && (b.entries.length || b.pins?.length))) continue;
    parts.push({ kind: b.kind, s: fromEditable(b) });
  }
  let out = '';
  parts.forEach((p, i) => {
    if (i) out += p.kind === 'text' || parts[i - 1].kind === 'text' || p.kind === 'warn' || parts[i - 1].kind === 'warn' ? '\n\n' : '\n';
    out += p.s;
  });
  return out ? out + '\n' : '';
}

type Add = { k: string; label: string; icon: string; make: (part: string) => Partial<Editable> };
const ADD: Record<string, Add> = {
  part: { k: 'part', label: 'Part', icon: '#', make: () => ({ kind: 'mission', level: 1 }) },
  sub: { k: 'sub', label: 'Sub-part', icon: '##', make: () => ({ kind: 'mission', level: 2 }) },
  step: { k: 'step', label: 'Step', icon: '☐', make: () => ({ kind: 'step' }) },
  text: { k: 'text', label: 'Text', icon: '¶', make: () => ({ kind: 'text' }) },
  tip: { k: 'tip', label: 'Tip', icon: '💡', make: () => ({ kind: 'tip' }) },
  photo: { k: 'photo', label: 'Picture', icon: '🖼', make: () => ({ kind: 'photo' }) },
  spoiler: { k: 'spoiler', label: 'Spoiler', icon: '🙈', make: () => ({ kind: 'warn', box: 'spoiler Spoiler' }) },
  warn: { k: 'warn', label: 'Missable', icon: '⚠', make: () => ({ kind: 'warn', box: 'warn Missable' }) },
  key: { k: 'key', label: 'Marker key', icon: '⭐', make: () => ({ kind: 'warn', box: 'key' }) },
  canon: { k: 'canon', label: 'Canon', icon: '📜', make: () => ({ kind: 'warn', box: 'canon Source' }) },
  inferred: { k: 'inferred', label: 'Inferred', icon: '🔗', make: () => ({ kind: 'warn', box: 'inferred' }) },
  theory: { k: 'theory', label: 'Theory', icon: '💭', make: () => ({ kind: 'warn', box: 'theory' }) },
  run: { k: 'run', label: 'Run card', icon: '🏁', make: () => ({ kind: 'warn', box: 'run Any%', text: 'Category: Any%\nPlatform: \nPB: ' }) },
  splits: { k: 'splits', label: 'Splits', icon: '⏱', make: () => ({ kind: 'warn', box: 'splits Any%', text: 'First split | 1:00.00' }) },
  trick: { k: 'trick', label: 'Trick', icon: '⚡', make: () => ({ kind: 'warn', box: 'trick Trick name', text: 'Difficulty: medium\nVideo: \nBackup: ' }) },
};
// speedrun and 100% tools never mix
const BY_TYPE: Record<string, string[]> = {
  speedrun: ['step', 'part', 'text', 'tip', 'trick', 'splits', 'run', 'photo', 'spoiler', 'sub'],
  lore: ['text', 'part', 'canon', 'inferred', 'theory', 'photo', 'spoiler', 'tip', 'sub', 'step'],
  boss: ['step', 'text', 'part', 'tip', 'photo', 'warn', 'spoiler', 'sub', 'key'],
  story: ['step', 'text', 'part', 'tip', 'photo', 'spoiler', 'warn', 'sub', 'key'],
  complete: ['step', 'text', 'part', 'tip', 'photo', 'warn', 'spoiler', 'sub', 'key'],
  collect: ['step', 'text', 'part', 'tip', 'photo', 'warn', 'spoiler', 'sub', 'key'],
};

/** What a box is called, and whether its first line has a title. */
const BOX: Record<string, { label: string; title?: string; hint: string }> = {
  spoiler: { label: 'Spoiler', title: 'What it hides', hint: 'Hidden until the reader taps it' },
  warn: { label: 'Warning', title: 'Missable', hint: 'What can be lost, and the moment it becomes impossible' },
  key: { label: 'Marker key', hint: 'One per line: an emoji, then what it means. ⭐ Hard to find' },
  canon: { label: 'Canon', title: 'Where the game says it', hint: 'What the game states' },
  inferred: { label: 'Inferred', hint: 'A conclusion that joins two canon facts' },
  theory: { label: 'Theory', hint: 'Speculation, with evidence for and against' },
  run: { label: 'Run card', title: 'Category', hint: 'Category, Platform, Version, Timing, PB, Leaderboard: one per line' },
  splits: { label: 'Splits', title: 'Category', hint: 'One split per line: name | time, like  Tutorial | 1:05.20' },
  trick: { label: 'Trick', title: 'Trick name', hint: 'Difficulty (easy, medium, hard, frame), Video, Backup, then how to do it' },
  info: { label: 'Note', title: 'Title', hint: '' },
};
const boxOf = (box: string) => {
  const [k, ...rest] = box.split(' ');
  return { k: k.toLowerCase(), title: rest.join(' '), meta: BOX[k.toLowerCase()] || { label: k, title: 'Title', hint: '' } };
};

export default function BlockEditor({
  body,
  onChange,
  type,
  part,
  images,
  pickImage,
}: {
  body: string;
  onChange: (body: string) => void;
  type: GuideType | string;
  /** what the writer calls a part: Chapter, Mission, Level… */
  part: string;
  images: Record<string, string>;
  /** opens the file picker; resolves with the uploaded image's key */
  pickImage: () => Promise<string | null>;
}) {
  const [list, setList] = useState<B[]>(() => parse(body));
  const last = useRef(body);
  const [menuAt, setMenuAt] = useState<number | null>(null); // insert after this index (-1: at the top)
  const focusId = useRef<number | null>(null);
  const root = useRef<HTMLDivElement>(null);

  // the text changed outside (Text view, import, review fixes): read it again
  useEffect(() => {
    if (body === last.current) return;
    last.current = body;
    setList(parse(body));
  }, [body]);

  useLayoutEffect(() => {
    if (focusId.current == null) return;
    const el = root.current?.querySelector<HTMLElement>(`[data-bid="${focusId.current}"] [data-f]`);
    focusId.current = null;
    if (el) {
      el.focus();
      el.scrollIntoView({ block: 'nearest' });
    }
  });

  const commit = (next: B[]) => {
    setList(next);
    const s = serialize(next);
    last.current = s;
    onChange(s);
  };
  const patch = (id: number, p: Partial<Editable>) => commit(list.map((b) => (b.id === id ? { ...b, ...p } : b)));
  const insert = async (at: number, a: Add) => {
    setMenuAt(null);
    const base: B = { kind: 'text', text: '', unverified: false, done: false, entries: [], level: 1, box: 'warn', image: '', id: ++seq, ...a.make(part) };
    if (a.k === 'photo') {
      const key = await pickImage();
      if (!key) return;
      base.image = key;
    }
    focusId.current = base.id;
    commit([...list.slice(0, at + 1), base, ...list.slice(at + 1)]);
  };
  const remove = (i: number) => {
    const prev = list[i - 1];
    if (prev) focusId.current = prev.id;
    commit(list.filter((_, j) => j !== i));
  };
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    commit(next);
  };

  const order = (BY_TYPE[type] || BY_TYPE.complete).map((k) => ADD[k]);
  const partLabel = part.trim() || 'Part';
  const labelOf = (a: Add) => (a.k === 'part' ? partLabel : a.k === 'sub' ? `Sub-${partLabel.toLowerCase()}` : a.label);

  const menu = (at: number) => (
    <div className="bk-menu" role="menu">
      {order.map((a) => (
        <button key={a.k} type="button" role="menuitem" className="bk-add" onClick={() => insert(at, a)}>
          <span aria-hidden="true">{a.icon}</span> {labelOf(a)}
        </button>
      ))}
    </div>
  );

  return (
    <div className="bk" ref={root}>
      {list.length ? null : (
        <div className="bk-empty">
          <b>Your guide is empty.</b> Start with a {partLabel.toLowerCase()}, a step or some text.
        </div>
      )}
      {list.map((b, i) => {
        const tools = (
          <span className="bk-tools">
            <button type="button" aria-label="Move up" title="Move up" onClick={() => move(i, -1)} disabled={!i}>
              ↑
            </button>
            <button type="button" aria-label="Move down" title="Move down" onClick={() => move(i, 1)} disabled={i === list.length - 1}>
              ↓
            </button>
            <button type="button" aria-label="Delete" title="Delete" onClick={() => remove(i)}>
              ✕
            </button>
          </span>
        );
        let inner: React.ReactNode;
        if (b.kind === 'mission')
          inner = (
            <div className={`bk-h bk-h${b.level}`}>
              <small>{b.level === 1 ? partLabel : `Sub-${partLabel.toLowerCase()}`}</small>
              <input
                data-f
                type="text"
                value={b.text}
                placeholder={b.level === 1 ? `${partLabel} name` : 'Name'}
                onChange={(e) => patch(b.id, { text: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    insert(i, ADD.step);
                  }
                }}
              />
            </div>
          );
        else if (b.kind === 'step')
          inner = (
            <div className="bk-step">
              <span className="bk-box" aria-hidden="true" />
              <AutoText
                value={b.text}
                placeholder="What to do, and exactly where"
                onChange={(v) => patch(b.id, { text: v.replace(/\n/g, ' ') })}
                onKeyDown={(e) => {
                  // Enter adds the next step, Backspace on an empty step removes it: a quick checklist
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    insert(i, ADD.step);
                  } else if (e.key === 'Backspace' && !b.text && !b.entries.length) {
                    e.preventDefault();
                    remove(i);
                  }
                }}
              />
              {[...b.entries.map((k) => `◆ ${k}`), ...(b.pins || []).map((k) => `📍 ${k}`), ...(b.tags || [])].map((t) => (
                <span key={t} className="bk-chip">
                  {t}
                </span>
              ))}
            </div>
          );
        else if (b.kind === 'tip')
          inner = (
            <div className="bk-tip">
              <small>💡 Tip</small>
              <AutoText value={b.text} placeholder="A shortcut, an easier way, something worth knowing" onChange={(v) => patch(b.id, { text: v })} />
            </div>
          );
        else if (b.kind === 'photo')
          inner = (
            <figure className="bk-photo">
              {images[b.image] ? <img src={mediaUrl(images[b.image])} alt="" /> : <div className="bk-noimg">Picture</div>}
              <input data-f type="text" value={b.text} placeholder="Caption (optional)" onChange={(e) => patch(b.id, { text: e.target.value })} />
            </figure>
          );
        else if (b.kind === 'warn') {
          const bx = boxOf(b.box);
          inner = (
            <div className={`bk-wbox bk-${bx.k}`}>
              <small>{bx.meta.label}</small>
              {bx.meta.title ? (
                <input
                  type="text"
                  className="bk-wtitle"
                  value={bx.title}
                  placeholder={bx.meta.title}
                  onChange={(e) => patch(b.id, { box: `${bx.k} ${e.target.value.replace(/\n/g, ' ')}`.trimEnd() || bx.k })}
                />
              ) : null}
              <AutoText value={b.text} placeholder={bx.meta.hint} onChange={(v) => patch(b.id, { text: v.replace(/^:::\s*$/gm, '') })} />
            </div>
          );
        } else inner = <AutoText value={b.text} placeholder="Write anything: what to do, the story so far, how a mechanic works…" onChange={(v) => patch(b.id, { text: v })} />;
        return (
          <div key={b.id} data-bid={b.id} className={`bk-b bk-k-${b.kind}`}>
            <div className="bk-row">
              <div className="bk-main">{inner}</div>
              {tools}
            </div>
            <div className="bk-ins">
              <button type="button" className="bk-plus" aria-expanded={menuAt === i} aria-label="Add a block here" title="Add a block here" onClick={() => setMenuAt(menuAt === i ? null : i)}>
                +
              </button>
              {menuAt === i ? menu(i) : null}
            </div>
          </div>
        );
      })}
      <div className="bk-end">
        <b>Add</b>
        {menu(list.length - 1)}
      </div>
    </div>
  );
}

function AutoText({ value, placeholder, onChange, onKeyDown }: { value: string; placeholder?: string; onChange: (v: string) => void; onKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = el.scrollHeight + 2 + 'px';
  }, [value]);
  return <textarea data-f ref={ref} rows={1} value={value} placeholder={placeholder} spellCheck onChange={(e) => onChange(e.target.value)} onKeyDown={onKeyDown} />;
}
