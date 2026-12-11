'use client';
// A new guide starts with three quick questions instead of a pre-filled template:
// what kind of guide, what the writer calls their sections, and a title.
// The answers build a near-empty starter, so any game gets its own shape.
import { useState } from 'react';
import { PART_IDEAS } from '@/lib/setup';
import type { GuideType } from '@/lib/types';

export const KINDS: { k: GuideType; label: string; icon: string; what: string; part: string }[] = [
  { k: 'complete', label: '100% walkthrough', icon: '✓', what: 'Everything in the game, with checklists readers tick, missables and collectibles.', part: 'Chapter' },
  { k: 'story', label: 'Story walkthrough', icon: '📖', what: 'Get through the story, step by step, with spoilers kept hidden.', part: 'Chapter' },
  { k: 'speedrun', label: 'Speedrun route', icon: '⏱', what: 'A run card, the route split by split, tricks and a splits timer.', part: 'Split' },
  { k: 'boss', label: 'Boss guide', icon: '⚔️', what: 'How to beat each boss: tells, phases and gear.', part: 'Boss' },
  { k: 'lore', label: 'Lore and theories', icon: '📜', what: 'What the game says, what follows from it, and what is theory.', part: 'Topic' },
];

const PARTS: Record<string, string[]> = {
  complete: PART_IDEAS,
  story: PART_IDEAS,
  speedrun: ['Split', 'Segment', 'Level', 'Area', 'Section'],
  boss: ['Boss', 'Fight', 'Section'],
  lore: ['Topic', 'Character', 'Place', 'Era', 'Section'],
};

/** The smallest guide that shows a new writer how theirs will look. Hints are written to be replaced. */
export function starter(type: GuideType, part: string): string {
  const p = part.trim() || 'Section';
  if (type === 'speedrun')
    return `:::run Any%
Category: Any%
Platform:
PB:
:::
# ${p} 1
- [ ] The first thing the runner does
# ${p} 2
- [ ] Next step of the route
`;
  if (type === 'lore')
    return `# ${p} 1
What this part covers.
:::canon Where the game says it
What the game states.
:::
`;
  if (type === 'boss')
    return `# ${p} 1
Recommended level and gear.
- [ ] Beat it
`;
  if (type === 'story')
    return `# ${p} 1
What to do first.
- [ ] First step
`;
  return `# ${p} 1
What happens here and where to go.
- [ ] First thing to do or collect
`;
}

export default function StartGuide({
  gameName,
  onChangeGame,
  onDone,
  onClose,
}: {
  gameName: string;
  onChangeGame: () => void;
  onDone: (a: { type: GuideType; part: string; title: string }) => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [type, setType] = useState<GuideType | null>(null);
  const [part, setPart] = useState('');
  const [title, setTitle] = useState('');
  const kind = KINDS.find((k) => k.k === type);

  return (
    <div className="edmodal" role="dialog" aria-modal="true" aria-labelledby="sg-h" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="edbox sgbox">
        <div className="sheet-h">
          <div>
            <small className="mute sg-n">Step {step} of 3 · {gameName}{' '}
              <button type="button" className="linkbtn sg-change" onClick={onChangeGame}>
                change game
              </button>
            </small>
            <b id="sg-h" style={{ fontSize: 20, display: 'block' }}>
              {step === 1 ? 'What kind of guide is it?' : step === 2 ? 'What do you call each part?' : 'Give it a title'}
            </b>
          </div>
          <button type="button" className="x" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </div>

        {step === 1 ? (
          <div className="sg-kinds">
            {KINDS.map((k) => (
              <button
                key={k.k}
                type="button"
                className="sg-kind"
                aria-pressed={type === k.k}
                onClick={() => {
                  setType(k.k);
                  setPart(k.part);
                  setStep(2);
                }}
              >
                <span className="sg-ic" aria-hidden="true">
                  {k.icon}
                </span>
                <span>
                  <b>{k.label}</b>
                  <small>{k.what}</small>
                </span>
              </button>
            ))}
          </div>
        ) : step === 2 ? (
          <>
            <p className="mute" style={{ margin: 0 }}>
              Your guide is split into parts. Call them whatever fits {gameName}: you can change this later.
            </p>
            <div className="chips">
              {(PARTS[type || 'complete'] || PART_IDEAS).map((p) => (
                <button key={p} type="button" className="chip" aria-pressed={part === p} onClick={() => setPart(p)}>
                  {p}
                </button>
              ))}
            </div>
            <label className="edf">
              <span>Or type your own</span>
              <input type="text" value={part} maxLength={24} placeholder="Mission, Dungeon, Week…" onChange={(e) => setPart(e.target.value)} />
            </label>
            <div className="sg-foot">
              <button type="button" className="btn" onClick={() => setStep(1)}>
                Back
              </button>
              <button
                type="button"
                className="btn pri"
                onClick={() => {
                  if (!title) setTitle(`${gameName} ${kind ? kind.label.toLowerCase() : 'guide'}`);
                  setStep(3);
                }}
              >
                Next
              </button>
            </div>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (type) onDone({ type, part: part.trim(), title: title.trim() });
            }}
            style={{ display: 'grid', gap: 12 }}
          >
            <label className="edf">
              <span>Title</span>
              <input type="text" autoFocus value={title} maxLength={140} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <p className="mute small" style={{ margin: 0 }}>
              Next you get a nearly empty guide with one {(part || 'section').toLowerCase()} in it. Tap <b>+</b> to add steps, tips, spoilers and pictures.
            </p>
            <div className="sg-foot">
              <button type="button" className="btn" onClick={() => setStep(2)}>
                Back
              </button>
              <button type="submit" className="btn pri">
                Start writing
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
