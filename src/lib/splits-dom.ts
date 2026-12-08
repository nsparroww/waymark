// Speedrun splits timer. Personal bests are kept in this browser.
import { esc, fmtD, fmtT, type SplitRow } from './format';

export type SplitApi = { split: () => void; destroy: () => void };
const getBest = (k: string): number[] | null => {
  try {
    return JSON.parse(localStorage.getItem(k) || 'null');
  } catch {
    return null;
  }
};

export function mountSplits(el: HTMLElement, sp: { title: string; rows: SplitRow[] }, key: string, toast: (m: string) => void, onActive: (a: SplitApi) => void): SplitApi {
  const st = { t0: 0, times: [] as number[], run: false };
  let raf = 0;
  const bestK = 'wm:best:' + key;
  el.innerHTML = `<div class="sphead"><b>${esc(sp.title)}</b><span class="clock">0:00.00</span></div><div class="spbtns"><button type="button" class="btn pri" data-a="go">Start</button><button type="button" class="btn" data-a="undo">Undo split</button><button type="button" class="btn" data-a="reset">Reset</button><span class="spkey">Space bar splits</span></div><div class="scroll"><table class="spt"><thead><tr><th>Segment</th><th class="n">Guide PB</th><th class="n">Your run</th><th class="n">+/−</th><th class="n">Your best</th></tr></thead><tbody></tbody></table></div>`;
  const clock = el.querySelector('.clock') as HTMLElement,
    tb = el.querySelector('tbody') as HTMLTableSectionElement,
    go = el.querySelector('[data-a=go]') as HTMLButtonElement;
  const now = () => (st.run || st.times.length ? (performance.now() - st.t0) / 1000 : 0);
  function draw() {
    const best = getBest(bestK),
      cur = st.times.length,
      t = now();
    tb.innerHTML = sp.rows
      .map((r, i) => {
        const live = i === cur && st.run,
          mine = i < cur ? st.times[i] : live ? t : null,
          d = mine != null && r.pb != null ? mine - r.pb : null;
        return `<tr class="${live ? 'cur' : ''}"><td>${esc(r.name)}</td><td class="n">${fmtT(r.pb)}</td><td class="n">${mine != null ? fmtT(mine) : '–'}</td><td class="n ${d == null ? '' : d < 0 ? 'ah' : 'bh'}">${d == null ? '–' : fmtD(d)}</td><td class="n">${best ? fmtT(best[i]) : '–'}</td></tr>`;
      })
      .join('');
  }
  function tick() {
    clock.textContent = fmtT(now());
    const row = tb.rows[st.times.length];
    if (row && st.run) {
      const r = sp.rows[st.times.length],
        t = now();
      row.cells[2].textContent = fmtT(t);
      if (r.pb != null) {
        const d = t - r.pb;
        row.cells[3].textContent = fmtD(d);
        row.cells[3].className = 'n ' + (d < 0 ? 'ah' : 'bh');
      }
    }
    raf = requestAnimationFrame(tick);
  }
  function reset() {
    onActive(api);
    cancelAnimationFrame(raf);
    st.times = [];
    st.run = false;
    clock.textContent = '0:00.00';
    go.textContent = 'Start';
    draw();
  }
  function split() {
    onActive(api);
    if (!st.run && st.times.length === sp.rows.length) reset();
    if (!st.run) {
      st.t0 = performance.now();
      st.run = true;
      go.textContent = 'Split';
      draw();
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
      return;
    }
    st.times.push(now());
    if (st.times.length === sp.rows.length) {
      st.run = false;
      cancelAnimationFrame(raf);
      const total = st.times[st.times.length - 1];
      clock.textContent = fmtT(total);
      go.textContent = 'Run again';
      const best = getBest(bestK);
      if (!best || total < best[best.length - 1]) {
        try {
          localStorage.setItem(bestK, JSON.stringify(st.times));
        } catch {}
        toast('New personal best: ' + fmtT(total));
      } else toast('Run finished: ' + fmtT(total));
    }
    draw();
  }
  const api: SplitApi = { split, destroy: () => cancelAnimationFrame(raf) };
  go.onclick = split;
  (el.querySelector('[data-a=undo]') as HTMLButtonElement).onclick = () => {
    onActive(api);
    if (st.times.length && st.run) {
      st.times.pop();
      draw();
    }
  };
  (el.querySelector('[data-a=reset]') as HTMLButtonElement).onclick = reset;
  draw();
  return api;
}
