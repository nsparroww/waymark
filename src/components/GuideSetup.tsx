'use client';
// Guide setup: the writer's own sandbox for one guide. Section name, emoji markers, tags, map pin
// types and which reader tools show. Every guide starts blank; nothing is shared between games.
import { useState } from 'react';
import { cleanSetup, EMOJI_IDEAS, PART_IDEAS, PIN_COLORS, TOOLS, type GuideSetup as Setup, type Marker, type PinType, type Tool } from '@/lib/setup';

export default function GuideSetup({
  initial,
  isRun = false,
  onSave,
  onClose,
}: {
  initial: Setup | null | undefined;
  /** speedrun guides have no trophies, compendium or missables list */
  isRun?: boolean;
  /** returns an error message, or nothing when saved */
  onSave: (s: Setup) => Promise<string | void> | string | void;
  onClose: () => void;
}) {
  const [part, setPart] = useState(initial?.part || '');
  const [markers, setMarkers] = useState<Marker[]>(initial?.markers?.length ? initial.markers : []);
  const [tags, setTags] = useState<string[]>(initial?.tags || []);
  const [tagIn, setTagIn] = useState('');
  const [pins, setPins] = useState<PinType[]>(initial?.pins || []);
  const [off, setOff] = useState<Tool[]>(initial?.off || []);
  const [pickFor, setPickFor] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const tools = (Object.keys(TOOLS) as Tool[]).filter((t) => !isRun || !['trophies', 'compendium', 'missables'].includes(t));
  const addTag = (raw: string) => {
    const t = raw.replace(/[(),@[\]]/g, '').trim().slice(0, 30);
    if (t && !tags.includes(t)) setTags([...tags, t]);
    setTagIn('');
  };

  async function save() {
    setErr('');
    setBusy(true);
    const s = cleanSetup({ part, markers, tags: tagIn.trim() ? [...tags, tagIn] : tags, pins, off });
    const e = await onSave(s);
    setBusy(false);
    if (e) setErr(e);
    else onClose();
  }

  return (
    <div className="edmodal" role="dialog" aria-modal="true" aria-labelledby="gs-h" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="edbox gsetup">
        <div className="sheet-h">
          <b id="gs-h">Guide setup</b>
          <button type="button" className="x" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <p className="mute small gs-lead">Make this guide yours. Everything here belongs to this guide only, so set it up however suits your game.</p>

        <section>
          <h3>Your sections are called</h3>
          <input type="text" value={part} maxLength={24} placeholder="Section" onChange={(e) => setPart(e.target.value)} aria-label="What a section is called" />
          <div className="chips gs-ideas">
            {PART_IDEAS.map((p) => (
              <button key={p} type="button" className="chip sm" aria-pressed={(part || 'Section') === p} onClick={() => setPart(p === 'Section' ? '' : p)}>
                {p}
              </button>
            ))}
          </div>
          <small className="mute">Used for “{part || 'Section'} 3”, “I’ve done up to a {(part || 'section').toLowerCase()}” and the counts on your guide.</small>
        </section>

        <section>
          <h3>Your markers</h3>
          <small className="mute">Emoji you put at the end of steps, like “Open the vault ⭐”. They show up as a key, and readers can filter by each one.</small>
          {markers.map((m, i) => (
            <div key={i} className="gs-row">
              <button type="button" className="gs-emoji" aria-label="Pick an emoji" onClick={() => setPickFor(pickFor === i ? null : i)}>
                {m.mark || '＋'}
              </button>
              <input type="text" value={m.text} maxLength={120} placeholder="What it means" onChange={(e) => setMarkers(markers.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} aria-label="What the marker means" />
              <button type="button" className="linkbtn" onClick={() => setMarkers(markers.filter((_, j) => j !== i))} aria-label="Remove marker">
                Remove
              </button>
              {pickFor === i ? (
                <div className="gs-pick">
                  {EMOJI_IDEAS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => {
                        setMarkers(markers.map((x, j) => (j === i ? { ...x, mark: em } : x)));
                        setPickFor(null);
                      }}
                    >
                      {em}
                    </button>
                  ))}
                  <input
                    type="text"
                    maxLength={8}
                    placeholder="or type one"
                    aria-label="Type your own emoji or symbol"
                    onChange={(e) => {
                      const v = e.target.value.trim();
                      if (v) setMarkers(markers.map((x, j) => (j === i ? { ...x, mark: v } : x)));
                    }}
                  />
                </div>
              ) : null}
            </div>
          ))}
          {markers.length < 12 ? (
            <button
              type="button"
              className="btn sm"
              onClick={() => {
                const used = new Set(markers.map((m) => m.mark));
                setMarkers([...markers, { mark: EMOJI_IDEAS.find((e) => !used.has(e)) || '⭐', text: '' }]);
                setPickFor(markers.length);
              }}
            >
              + Add a marker
            </button>
          ) : null}
        </section>

        <section>
          <h3>Your tags</h3>
          <small className="mute">Words readers can filter steps by, like “DLC” or “Hard mode”. They’re suggested when you tag a step.</small>
          {tags.length ? (
            <div className="chips">
              {tags.map((t) => (
                <button key={t} type="button" className="chip sm" onClick={() => setTags(tags.filter((x) => x !== t))} aria-label={`Remove tag ${t}`}>
                  {t} <span aria-hidden="true">×</span>
                </button>
              ))}
            </div>
          ) : null}
          <input
            type="text"
            value={tagIn}
            maxLength={30}
            placeholder="Type a tag and press Enter"
            enterKeyHint="done"
            onChange={(e) => (e.target.value.endsWith(',') ? addTag(e.target.value.slice(0, -1)) : setTagIn(e.target.value))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addTag(tagIn);
              }
            }}
            onBlur={() => tagIn.trim() && addTag(tagIn)}
            aria-label="New tag"
          />
        </section>

        <section>
          <h3>Map pin types</h3>
          <small className="mute">{pins.length ? 'Your own pin types, in your colours.' : 'Using the standard types (chest, collectible, boss, lore, character, point of interest). Add your own to replace them.'}</small>
          {pins.map((p, i) => (
            <div key={i} className="gs-row">
              <span className="gs-colors" role="group" aria-label="Colour">
                {PIN_COLORS.map((c) => (
                  <button key={c} type="button" style={{ background: c }} aria-pressed={p.color === c} aria-label={`Colour ${c}`} onClick={() => setPins(pins.map((x, j) => (j === i ? { ...x, color: c } : x)))} />
                ))}
              </span>
              <input type="text" value={p.label} maxLength={30} placeholder="Pin type, e.g. Shrine" onChange={(e) => setPins(pins.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} aria-label="Pin type name" />
              <button type="button" className="linkbtn" onClick={() => setPins(pins.filter((_, j) => j !== i))} aria-label="Remove pin type">
                Remove
              </button>
            </div>
          ))}
          {pins.length < 16 ? (
            <button type="button" className="btn sm" onClick={() => setPins([...pins, { key: 'u' + Math.random().toString(36).replace(/[^a-z]/g, '').slice(0, 7), label: '', color: PIN_COLORS[pins.length % PIN_COLORS.length] }])}>
              + Add a pin type
            </button>
          ) : null}
        </section>

        <section>
          <h3>Tools readers see</h3>
          <div className="chips">
            {tools.map((t) => (
              <button key={t} type="button" className="chip sm" aria-pressed={!off.includes(t)} onClick={() => setOff(off.includes(t) ? off.filter((x) => x !== t) : [...off, t])}>
                {!off.includes(t) ? '✓ ' : ''}
                {TOOLS[t]}
              </button>
            ))}
          </div>
          <small className="mute">Tools only show when your guide has something for them, like a map or missables.</small>
        </section>

        {err ? (
          <p className="danger small" role="alert">
            {err}
          </p>
        ) : null}
        <div className="gs-acts">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn pri" onClick={save} disabled={busy}>
            {busy ? 'Saving…' : 'Save setup'}
          </button>
        </div>
      </div>
    </div>
  );
}
