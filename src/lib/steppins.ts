// Map pins on guide steps. They live in guides.pins with cat 'step', in the game map's
// coordinates, and a step points at its pin with @pin(id).
import type { Pin } from './types';

export const STEP_COLOR = '#ff5a1f';
export const isStepPin = (p: Pin) => p.cat === 'step';

/** Step pins from the browser, checked: at most 500, numbers in range, short labels. */
export function cleanStepPins(raw: unknown): Pin[] {
  if (!Array.isArray(raw)) return [];
  const out: Pin[] = [];
  const seen = new Set<string>();
  for (const p of raw.slice(0, 500)) {
    const id = String(p?.id ?? '');
    const x = Number(p?.x),
      y = Number(p?.y);
    if (!/^[\w-]{1,24}$/.test(id) || seen.has(id) || !Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 1e6 || Math.abs(y) > 1e6) continue;
    seen.add(id);
    out.push({ id, x: +x.toFixed(5), y: +y.toFixed(5), cat: 'step', label: String(p?.label ?? '').trim().slice(0, 120) || 'Step' });
  }
  return out;
}

/** Keeps every other pin, and the step pins a step still points at. */
export function pruneStepPins(pins: Pin[], body: string): Pin[] {
  const used = new Set([...body.matchAll(/@pin\(([\w-]+)\)/g)].map((m) => m[1]));
  return pins.filter((p) => !isStepPin(p) || used.has(p.id));
}

export function newPinId(pins: Pin[]): string {
  let n = 1;
  while (pins.some((p) => p.id === 's' + n)) n++;
  return 's' + n;
}

/** A short pop-up label from a step's markup. */
export const pinLabel = (step: string) =>
  step
    .replace(/^\s*[-*] \[[ x]\]\s*(\?\s*)?/i, '')
    .replace(/@(entry|pin|tag)\([^)]*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120) || 'Step';
