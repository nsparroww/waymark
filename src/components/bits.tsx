import Link from 'next/link';
import { cover } from '@/lib/art';
import { esc, fmtDate, TYPES } from '@/lib/format';
import type { Game, GuideListItem, GuideType } from '@/lib/types';

export function TypeBadge({ type }: { type: GuideType }) {
  const t = TYPES[type];
  return (
    <span className="badge" style={{ ['--c' as string]: t.c }}>
      {t.label}
    </span>
  );
}

export function Cover({ game, className = 'art' }: { game: Pick<Game, 'id' | 'name' | 'art' | 'cover_url'>; className?: string }) {
  const html = game.cover_url
    ? `<img src="${esc(game.cover_url)}" alt="" loading="lazy" style="width:100%;height:100%;object-fit:cover">`
    : cover(game.art, game.name, game.id.replace(/[^a-z0-9]/g, ''));
  return <div className={className} dangerouslySetInnerHTML={{ __html: html }} />;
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
    <Link className="grow" href={`/guides/${g.id}`}>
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

export function GameCard({ game, count }: { game: Game; count: number }) {
  return (
    <Link className="game" href={`/games/${game.id}`}>
      <Cover game={game} />
      <div className="t">
        <h3>
          {game.name}
          {game.is_sample ? <span className="tag">Sample</span> : null}
        </h3>
        <div className="mute" style={{ fontSize: 14.5 }}>
          {[game.genre, game.release_year].filter(Boolean).join(' · ')} · {count ? `${count} guide${count === 1 ? '' : 's'}` : 'no guides yet'}
        </div>
      </div>
    </Link>
  );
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
