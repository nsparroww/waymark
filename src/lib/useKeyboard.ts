'use client';
// Keeps bottom panels usable while the on-screen keyboard is up.
// iOS either leaves fixed panels under the keyboard (older Safari) or shrinks the page (newer iOS),
// and neither tells the page directly. So this tracks the visible part of the screen (visualViewport):
//   --vvh  visible height · --vvt  its offset from the top · --kb  keyboard height over the layout
// and sets <html class="kb-open"> while a keyboard is up: measured, or inferred from a focused
// text field on a touch screen (the only signal when iOS shrinks the whole page).
import { useEffect } from 'react';

const TEXT = 'input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=button]):not([type=submit]),textarea,[contenteditable=true]';

export function useKeyboard() {
  useEffect(() => {
    const vv = window.visualViewport;
    const root = document.documentElement;
    const touch = window.matchMedia('(pointer: coarse)').matches;
    let raf = 0;
    let typing = false;
    let touchedAt = 0; // last time the user touched or typed: a keyboard only opens on their gesture
    const sync = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const h = vv ? vv.height : window.innerHeight;
        const top = vv ? vv.offsetTop : 0;
        const kb = Math.max(0, root.clientHeight - h - top);
        root.style.setProperty('--vvh', h + 'px');
        root.style.setProperty('--vvt', top + 'px');
        root.style.setProperty('--kb', kb + 'px');
        root.classList.toggle('kb-open', kb > 120 || typing);
      });
    };
    const reveal = (el: Element) => {
      // after the keyboard has finished sliding in, bring the field into view inside its panel
      for (const ms of [60, 350]) setTimeout(() => document.activeElement === el && el.scrollIntoView({ block: 'nearest' }), ms);
    };
    const onIn = (e: FocusEvent) => {
      const el = e.target as Element;
      if (!touch || !el?.matches?.(TEXT)) return;
      // focus set by code after a save (no touch just before) brings no keyboard on iOS
      if (Date.now() - touchedAt > 1000) return;
      typing = true;
      sync();
      reveal(el);
    };
    const onOut = () => {
      // focus may be moving to the next field: check once it has landed
      setTimeout(() => {
        typing = typing && touch && !!document.activeElement?.matches?.(TEXT);
        sync();
      }, 120);
    };
    const onDown = (e: Event) => {
      touchedAt = Date.now();
      // tapping anywhere that is not a field or a control closes the keyboard, as in native apps
      const t = e.target as Element;
      const a = document.activeElement as HTMLElement | null;
      if (touch && a?.matches?.(TEXT) && !t?.closest?.('input,textarea,select,button,label,a,[contenteditable=true]')) a.blur();
    };
    const onKey = () => (touchedAt = Date.now());
    sync();
    vv?.addEventListener('resize', sync);
    vv?.addEventListener('scroll', sync);
    document.addEventListener('focusin', onIn);
    document.addEventListener('focusout', onOut);
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      cancelAnimationFrame(raf);
      vv?.removeEventListener('resize', sync);
      vv?.removeEventListener('scroll', sync);
      document.removeEventListener('focusin', onIn);
      document.removeEventListener('focusout', onOut);
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
      root.classList.remove('kb-open');
      ['--vvh', '--vvt', '--kb'].forEach((v) => root.style.removeProperty(v));
    };
  }, []);
}
