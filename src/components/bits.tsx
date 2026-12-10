import Link from 'next/link';
import { cover } from '@/lib/art';
import { esc, fmtDate, TYPES } from '@/lib/format';
import { mediaUrl } from '@/lib/media';
import type { Game, GuideListItem, GuideType } from '@/lib/types';
import { guidePath } from '@/lib/guide-url';

export function TypeBadge({ type }: { type: GuideType }) {
  const t = TYPES[type];
  return (
    <span className="badge" style={{ ['--c' as string]: t.c }}>
      {t.label}
    </span>
  );
}

/** Box art over a blurred, enlarged copy of itself, so covers of any shape fill the frame without cropping. */
export function Cover({ game, className = 'art' }: { game: Pick<Game, 'id' | 'name' | 'art' | 'cover_url'>; className?: string }) {
  const src = game.cover_url ? mediaUrl(game.cover_url) : '';
  const html = src
    ? `<img class="bg" src="${esc(src)}" alt="" aria-hidden="true" loading="lazy" decoding="async"><img class="box" src="${esc(src)}" alt="${esc(game.name)} cover" loading="lazy" decoding="async">`
    : cover(game.art, game.name, game.id.replace(/[^a-z0-9]/g, ''));
  return <div className={className + (src ? ' hascover' : '')} dangerouslySetInnerHTML={{ __html: html }} />;
}

/** "The Legend of Zelda: Ocarina of Time" in the Zelda series reads as "Ocarina of Time". */
export function shortName(game: Pick<Game, 'name' | 'series'>) {
  const pre = game.series ? game.series + ': ' : '';
  return pre && game.name.startsWith(pre) && game.name.length > pre.length ? game.name.slice(pre.length) : game.name;
}

export const THUMB = (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden="true">
    <path d="M7 11v9H4v-9zM7 11l4-8c1.7 0 2.6 1.2 2.3 2.8L12.8 9H19a2 2 0 012 2.3l-1.2 7A2 2 0 0117.8 20H7" />
  </svg>
);

export function GuideRow({ g, done, next }: { g: GuideListItem; done?: number; next?: string }) {
  const pct = g.check_count ? Math.round(((done || 0) / g.check_count) * 100) : 0;
  const author = g.author?.username || g.author_name || 'deleted user';
  return (
    <Link className="grow" href={`${guidePath(g)}${next ? '#next' : ''}`}>
      {g.game ? <Cover game={g.game} className="thumb" /> : <span />}
      <div>
        <TypeBadge type={g.type} /> <span className="meta">{g.game?.name}</span>
        <h3>{g.title}</h3>
        <div className="meta">
          <span className="likes" title="Readers who found it helpful">
            {THUMB}
            {g.like_count}
          </span>{' '}
          · by {author} · v{g.version} · updated {fmtDate(g.updated_at)} · {g.section_count} sections
          {g.check_count ? ` · ${g.check_count} checks` : ''}
          {g.pin_count ? ` · ${g.pin_count} map pins` : ''}
          {g.has_splits ? ' · splits timer' : ''}
        </div>
        {next ? <div className="nextline">Next: {next}</div> : null}
      </div>
      {g.check_count ? (
        <div className="ring" style={{ ['--p' as string]: pct }} title="Your progress">
          <span>{pct}%</span>
        </div>
      ) : (
        <span />
      )}
    </Link>
  );
}

export function GameCard({ game, count, short }: { game: Game; count: number; short?: boolean }) {
  const title = short ? shortName(game) : game.name;
  return (
    <Link className="game" href={`/games/${game.id}`} title={game.name}>
      <Cover game={game} />
      <div className="t">
        <h3>
          {title}
          {game.is_sample ? <span className="tag">Sample</span> : null}
        </h3>
        <div className="mute gmeta">
          {[game.release_year, count ? `${count} guide${count === 1 ? '' : 's'}` : 'no guides yet'].filter(Boolean).join(' · ')}
        </div>
      </div>
    </Link>
  );
}

/** Groups games by series, games without one last under "More games". */
export function bySeries(games: Game[], newestFirst = false) {
  const groups = new Map<string, Game[]>();
  for (const g of games) {
    const k = g.series || '';
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(g);
  }
  const dir = newestFirst ? -1 : 1;
  for (const list of groups.values()) list.sort((a, b) => dir * ((a.release_year || 0) - (b.release_year || 0)) || a.name.localeCompare(b.name));
  return [...groups.entries()]
    .sort(([a, x], [b, y]) => (a ? 0 : 1) - (b ? 0 : 1) || y.length - x.length || a.localeCompare(b))
    .map(([series, list]) => ({ series: series || 'More games', key: series, games: list }));
}

export function SortSeg({ base, sort, extra = {} }: { base: string; sort: string; extra?: Record<string, string | undefined> }) {
  const href = (s: string) => {
    const p = new URLSearchParams(Object.entries({ ...extra, sort: s }).filter(([, v]) => v) as [string, string][]);
    return `${base}?${p}`;
  };
  return (
    <div className="seg" role="group" aria-label="Sort guides">
      <Link href={href('top')} aria-current={(sort !== 'new') ? 'true' : undefined} className="segl" scroll={false}>
        Most helpful
      </Link>
      <Link href={href('new')} aria-current={(sort === 'new') ? 'true' : undefined} className="segl" scroll={false}>
        Newest
      </Link>
    </div>
  );
}

export function TypeChips({ base, type, extra = {}, only }: { base: string; type?: string; extra?: Record<string, string | undefined>; only?: string[] }) {
  const href = (t?: string) => {
    const p = new URLSearchParams(Object.entries({ ...extra, type: t }).filter(([, v]) => v) as [string, string][]);
    const s = p.toString();
    return s ? `${base}?${s}` : base;
  };
  const keys = (Object.keys(TYPES) as GuideType[]).filter((k) => !only || only.includes(k));
  return (
    <div className="chips" style={{ marginBottom: 16 }}>
      <Link className="chip" href={href(undefined)} aria-current={(!type) ? 'true' : undefined} scroll={false}>
        All
      </Link>
      {keys.map((k) => (
        <Link key={k} className="chip" href={href(k)} aria-current={(type === k) ? 'true' : undefined} scroll={false} style={{ ['--c' as string]: TYPES[k].c }}>
          <i />
          {TYPES[k].label}
        </Link>
      ))}
    </div>
  );
}
