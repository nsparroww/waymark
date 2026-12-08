'use client';
// iOS Safari keeps fixed elements under the on-screen keyboard. This tracks the visible part
// of the screen (visualViewport) in CSS variables so bottom panels can sit above the keyboard:
//   --vvh  visible height · --vvt  its offset from the top · --kb  keyboard height
// and toggles <html class="kb-open"> while a keyboard is up.
import { useEffect } from 'react';

export function useKeyboard() {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    let raf = 0;
    const sync = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const kb = Math.max(0, root.clientHeight - vv.height - vv.offsetTop);
        root.style.setProperty('--vvh', vv.height + 'px');
        root.style.setProperty('--vvt', vv.offsetTop + 'px');
        root.style.setProperty('--kb', kb + 'px');
        root.classList.toggle('kb-open', kb > 120);
      });
    };
    sync();
    vv.addEventListener('resize', sync);
    vv.addEventListener('scroll', sync);
    return () => {
      cancelAnimationFrame(raf);
      vv.removeEventListener('resize', sync);
      vv.removeEventListener('scroll', sync);
      root.classList.remove('kb-open');
      ['--vvh', '--vvt', '--kb'].forEach((v) => root.style.removeProperty(v));
    };
  }, []);
}
