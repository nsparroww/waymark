'use client';
// Auto (the phone's setting) / Light / Dark. Saved in this browser; applied before paint by THEME_BOOT.
import { useEffect, useState } from 'react';

type Mode = 'auto' | 'light' | 'dark';
const KEY = 'wm:theme';

/** Runs in <head> before the page paints, so a saved choice never flashes the other theme. */
export const THEME_BOOT = `try{var t=localStorage.getItem('${KEY}');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}`;

function apply(m: Mode) {
  const root = document.documentElement;
  if (m === 'auto') {
    localStorage.removeItem(KEY);
    root.removeAttribute('data-theme');
  } else {
    localStorage.setItem(KEY, m);
    root.setAttribute('data-theme', m);
  }
}

export default function ThemeSwitch() {
  const [mode, setMode] = useState<Mode>('auto');
  useEffect(() => {
    const t = localStorage.getItem(KEY);
    // Browser-only storage can only be read after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (t === 'light' || t === 'dark') setMode(t);
  }, []);
  const pick = (m: Mode) => {
    setMode(m);
    apply(m);
  };
  return (
    <div className="themesw" role="group" aria-label="Colour theme">
      {(['auto', 'light', 'dark'] as Mode[]).map((m) => (
        <button key={m} type="button" aria-pressed={mode === m} onClick={() => pick(m)}>
          {m === 'auto' ? 'Auto' : m === 'light' ? 'Light' : 'Dark'}
        </button>
      ))}
    </div>
  );
}
