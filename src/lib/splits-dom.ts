// Speedrun splits timer. Personal bests and best segments ("golds") are kept in this browser.
import { esc, fmtD, fmtT, type SplitRow } from './format';
import { toLss } from './livesplit';

export type SplitApi = { split: () => void; destroy: () => void };
type Opts = { game?: string; onSegment?: (next: number, name: string | null) => void };
const get = (k: string): number[] | null => {
  try {
    return JSON.parse(localStorage.getItem(k) || 'null');
  } catch {
    return null;
  }
};
const put = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {}
};

export function mountSplits(el: HTMLElement, sp: { title: string; rows: SplitRow[] }, key: string, toast: (m: string) => void, onActive: (a: SplitApi) => void, opts: Opts = {}): SplitApi {
  // prev: what the saved best segment was before this run beat it, so Undo can put it back
  const st = { t0: 0, times: [] as number[], run: false, golds: new Set<number>(), prev: new Map<number, number | null>() };
  let raf = 0;
  const bestK = 'wm:best:' + key,
    goldK = 'wm:gold:' + key;
  el.innerHTML = `<div class="sphead"><b>${esc(sp.title)}</b><span class="clock">0:00.00</span></div><div class="spsob"></div><div class="spbtns"><button type="button" class="btn pri" data-a="go">Start</button><button type="button" class="btn" data-a="undo">Undo split</button><button type="button" class="btn" data-a="reset">Reset</button><button type="button" class="btn" data-a="lss" title="Download these splits for LiveSplit">⬇ LiveSplit</button><span class="spkey">Space bar splits</span></div><div class="scroll"><table class="spt"><thead><tr><th>Segment</th><th class="n">Guide PB</th><th class="n">Your run</th><th class="n">+/−</th><th class="n">Your best</th></tr></thead><tbody></tbody></table></div>`;
  const clock = el.querySelector('.clock') as HTMLElement,
    sob = el.querySelector('.spsob') as HTMLElement,
    tb = el.querySelector('tbody') as HTMLTableSectionElement,
    go = el.querySelector('[data-a=go]') as HTMLButtonElement;
  // a small floating timer while the run is going and the table is scrolled away
  const mini = document.createElement('div');
  mini.className = 'spmini';
  mini.hidden = true;
  mini.innerHTML = `<span class="clock">0:00.00</span><small></small><button type="button" class="btn pri sm">Split</button>`;
  document.body.appendChild(mini);
  const mclock = mini.querySelector('.clock') as HTMLElement,
    mseg = mini.querySelector('small') as HTMLElement;
  let inView = true;
  const io = new IntersectionObserver((e) => {
    inView = e[0].isIntersecting;
    showMini();
  });
  io.observe(el);
  function showMini() {
    mini.hidden = inView || !st.run;
    mseg.textContent = st.run ? sp.rows[st.times.length]?.name || '' : '';
  }
  const now = () => (st.run || st.times.length ? (performance.now() - st.t0) / 1000 : 0);
  const seg = (times: number[], i: number) => times[i] - (i ? times[i - 1] : 0);

  function drawSob() {
    const g = get(goldK);
    const full = g && g.length === sp.rows.length && g.every((x) => typeof x === 'number');
    sob.textContent = full ? `Sum of best: ${fmtT(g!.reduce((a, b) => a + b, 0))}` : g ? 'Best segments are saved as you run' : '';
  }
  function draw() {
    const best = get(bestK),
      gold = get(goldK),
      cur = st.times.length,
      t = now();
    tb.innerHTML = sp.rows
      .map((r, i) => {
        const live = i === cur && st.run,
          mine = i < cur ? st.times[i] : live ? t : null,
          d = mine != null && r.pb != null ? mine - r.pb : null,
          // a gold: this segment beat your best time for it
          isGold = i < cur && gold?.[i] != null && st.golds.has(i);
        return `<tr class="${live ? 'cur' : ''}"><td>${esc(r.name)}</td><td class="n">${fmtT(r.pb)}</td><td class="n">${mine != null ? fmtT(mine) : '–'}</td><td class="n ${isGold ? 'gold' : d == null ? '' : d < 0 ? 'ah' : 'bh'}">${isGold ? '★ ' : ''}${d == null ? (isGold ? 'gold' : '–') : fmtD(d)}</td><td class="n">${best ? fmtT(best[i]) : '–'}</td></tr>`;
      })
      .join('');
    drawSob();
    showMini();
  }
  function tick() {
    clock.textContent = mclock.textContent = fmtT(now());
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
    st.golds = new Set();
    st.prev = new Map();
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
      opts.onSegment?.(0, sp.rows[0]?.name ?? null);
      return;
    }
    st.times.push(now());
    const i = st.times.length - 1;
    const gold = get(goldK) || [];
    const s = seg(st.times, i);
    if (gold[i] == null || s < gold[i]) {
      st.prev.set(i, gold[i] ?? null);
      gold[i] = s;
      put(goldK, gold);
      st.golds.add(i);
    }
    if (st.times.length === sp.rows.length) {
      st.run = false;
      cancelAnimationFrame(raf);
      const total = st.times[st.times.length - 1];
      clock.textContent = fmtT(total);
      go.textContent = 'Run again';
      const best = get(bestK);
      if (!best || total < best[best.length - 1]) {
        put(bestK, st.times);
        toast('New personal best: ' + fmtT(total));
      } else toast('Run finished: ' + fmtT(total));
    } else opts.onSegment?.(st.times.length, sp.rows[st.times.length]?.name ?? null);
    draw();
  }
  const api: SplitApi = {
    split,
    destroy: () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      mini.remove();
    },
  };
  go.onclick = split;
  (mini.querySelector('button') as HTMLButtonElement).onclick = split;
  (el.querySelector('[data-a=undo]') as HTMLButtonElement).onclick = () => {
    onActive(api);
    if (st.times.length && st.run) {
      st.times.pop();
      const i = st.times.length;
      // an undone split must not leave its time behind as a best segment
      if (st.golds.has(i)) {
        const gold: (number | null)[] = get(goldK) || [];
        gold[i] = st.prev.get(i) ?? null;
        put(goldK, gold);
      }
      st.golds.delete(i);
      st.prev.delete(i);
      draw();
    }
  };
  (el.querySelector('[data-a=reset]') as HTMLButtonElement).onclick = reset;
  (el.querySelector('[data-a=lss]') as HTMLButtonElement).onclick = () => {
    const xml = toLss({ game: opts.game || '', category: sp.title, rows: sp.rows, best: get(bestK), golds: get(goldK) });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([xml], { type: 'application/xml' }));
    a.download = `${(opts.game ? opts.game + ' - ' : '') + sp.title}`.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) + '.lss';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast('Splits downloaded: open the file in LiveSplit');
  };
  draw();
  return api;
}
