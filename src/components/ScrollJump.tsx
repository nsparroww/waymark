'use client';
// One round button on long pages: in the top half it jumps to the bottom, in the bottom half back to the top.
// It sits above whatever bar is fixed at the bottom of the page (guide bar, Play mode dock, bulk bar, splits timer…).
import { useEffect, useRef, useState } from 'react';

const BARS = '.fab, .playdock, .bulkbar, .missalert, .spmini';

/** Where "bottom" is: in Play mode the newest step, just above the add bar (as after adding); elsewhere the page end. */
function bottomTarget() {
  const el = document.scrollingElement || document.documentElement;
  const max = el.scrollHeight - innerHeight;
  const end = document.querySelector('.playend'),
    dock = document.querySelector('.playdock');
  if (!end || !dock) return max;
  return Math.min(max, Math.max(0, Math.round(scrollY + end.getBoundingClientRect().bottom - (dock.getBoundingClientRect().top - 14))));
}

export default function ScrollJump() {
  const [st, setSt] = useState<{ show: boolean; down: boolean; bottom: number }>({ show: false, down: true, bottom: 16 });
  const raf = useRef(0);

  useEffect(() => {
    // at most one measure per frame. Not cancel-and-reschedule: a splits timer changes the page every frame, which would push the measure back forever
    const measure = () => {
      if (raf.current) return;
      raf.current = requestAnimationFrame(() => {
        raf.current = 0;
        const el = document.scrollingElement || document.documentElement;
        const max = el.scrollHeight - innerHeight;
        const show = max > innerHeight * 0.8;
        // clear the fixed bars along the bottom edge on the right
        let bottom = 16;
        for (const b of document.querySelectorAll<HTMLElement>(BARS)) {
          const r = b.getBoundingClientRect();
          if (!r.height || r.top >= innerHeight || r.right < innerWidth - 70) continue;
          bottom = Math.max(bottom, innerHeight - r.top + 10);
        }
        const down = scrollY < bottomTarget() / 2;
        setSt((s) => (s.show === show && s.down === down && s.bottom === bottom ? s : { show, down, bottom }));
      });
    };
    measure();
    addEventListener('scroll', measure, { passive: true });
    addEventListener('resize', measure);
    // pages grow (steps added, sections opened) and bars come and go
    const ro = new ResizeObserver(measure);
    ro.observe(document.body);
    // the running clock and times of a splits timer change every frame; they never move a bar
    const mo = new MutationObserver((recs) => {
      if (recs.some((r) => !(r.target as Element).closest?.('.clock, .spt'))) measure();
    });
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });
    return () => {
      cancelAnimationFrame(raf.current);
      raf.current = 0;
      removeEventListener('scroll', measure);
      removeEventListener('resize', measure);
      ro.disconnect();
      mo.disconnect();
    };
  }, []);

  if (!st.show) return null;
  const jump = () => {
    window.scrollTo({ top: st.down ? bottomTarget() : 0, behavior: 'smooth' });
  };
  return (
    // a bar already includes the home-indicator gap; with none, add it
    <button
      type="button"
      className="scrolljump"
      style={{ bottom: st.bottom > 16 ? st.bottom : `calc(16px + env(safe-area-inset-bottom, 0px))` }} onClick={jump} aria-label={st.down ? 'Scroll to the bottom' : 'Scroll to the top'} title={st.down ? 'To the bottom' : 'To the top'}>
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" style={{ rotate: st.down ? '180deg' : '0deg' }}>
        <path d="M12 5l-7 7m7-7l7 7M12 5v14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}
