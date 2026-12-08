'use client';
// Loads the free English spell checker on demand (about 550 KB, only when "Check my guide" opens).
import type { Speller } from './checker';

let loading: Promise<Speller> | null = null;

// UK / Canadian spellings the US dictionary does not list: colour, centre, realise, travelled…
function variants(w: string): string[] {
  const l = w.toLowerCase();
  const out = [l.replace(/our(s|ed|ing|ful|ite|ites)?$/, 'or$1'), l.replace(/is(e|es|ed|ing|ation|ations)$/, 'iz$1'), l.replace(/ys(e|es|ed|ing)$/, 'yz$1'), l.replace(/tre(s)?$/, 'ter$1'), l.replace(/([aeiou])ll(ed|ing|er|ers)$/, '$1l$2'), l.replace(/ogue(s)?$/, 'og$1'), l.replace(/ence$/, 'ense'), l.replace(/^grey/, 'gray')];
  return out.filter((v) => v !== l);
}

export function loadSpeller(): Promise<Speller> {
  loading ||= (async () => {
    const [{ default: nspell }, aff, dic] = await Promise.all([import('nspell'), fetch('/dict/en.aff').then((r) => r.text()), fetch('/dict/en.dic').then((r) => r.text())]);
    const sp = nspell(aff, dic);
    return {
      correct: (w: string) => sp.correct(w) || variants(w).some((v) => sp.correct(v)),
      suggest: (w: string) => sp.suggest(w),
    };
  })();
  loading.catch(() => (loading = null));
  return loading;
}
