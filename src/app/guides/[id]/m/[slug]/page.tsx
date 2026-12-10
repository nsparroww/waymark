import { abs, bothNames, breadcrumbs, shortGame } from '@/lib/seo';
import JsonLd from '@/components/JsonLd';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { guideIdFrom, guideKey, guidePath } from '@/lib/guide-url';
import { cache } from 'react';
import { anonDb } from '@/lib/site';
import { loadCompendium } from '@/lib/compendium';
import { missions } from '@/lib/missions';
import { render } from '@/lib/format';

// Published guides only, so the page is the same for everyone: cached, rebuilt every two minutes and after the author saves.
export const revalidate = 120;
export function generateStaticParams() {
  return [];
}

// One mission of a published guide as its own page, so search engines can send players straight to it.
const load = cache(async (id: string) => {
  const sb = anonDb();
  const gid = await guideIdFrom(sb, id);
  if (!gid) return null;
  const { data: g } = await sb.from('guides').select('*,author:profiles(username),game:games(id,name)').eq('id', gid).eq('status', 'published').maybeSingle();
  return g ? { sb, g, list: missions(g.body), game: g.game as unknown as { id: string; name: string }, author: (g.author as unknown as { username: string } | null)?.username || null } : null;
});

const plain = (md: string) =>
  md
    .split('\n')
    .filter((l) => /^\s*[-*] \[[ x]\]/i.test(l))
    .map((l) => l.replace(/^\s*[-*] \[[ x]\]\s*(\?\s*)?/i, '').replace(/@(entry|pin|tag)\([^)]*\)/g, '').replace(/[*_`|]/g, '').trim())
    .filter(Boolean);

export async function generateMetadata(props: PageProps<'/guides/[id]/m/[slug]'>): Promise<Metadata> {
  const { id, slug } = await props.params;
  const d = await load(id);
  const m = d?.list.find((x) => x.slug === slug);
  if (!d || !m) return { title: 'Not found' };
  const steps = plain(m.body);
  return {
    title: `${m.title}: ${shortGame(d.game.name)} walkthrough`,
    description: (steps.length ? `${m.title} in ${bothNames(d.game.name)}, step by step: ${steps.slice(0, 3).join('; ')}${steps.length > 3 ? '…' : '.'}` : `${m.title} in ${bothNames(d.game.name)}.`).slice(0, 300),
    alternates: { canonical: `${guidePath(d.g)}/m/${slug}` },
  };
}

export default async function MissionPage(props: PageProps<'/guides/[id]/m/[slug]'>) {
  const { id, slug } = await props.params;
  const d = await load(id);
  const i = d ? d.list.findIndex((x) => x.slug === slug) : -1;
  if (!d || i < 0) notFound();
  if (id !== guideKey(d.g)) permanentRedirect(`${guidePath(d.g)}/m/${slug}`);
  const m = d.list[i];
  const comp = await loadCompendium(d.sb, d.g.game_id);
  const r = render({ id: d.g.id, game_id: d.g.game_id, title: d.g.title, body: m.body, pins: d.g.pins || [], images: d.g.images || {}, map: null }, comp.entries);
  const prev = d.list[i - 1],
    next = d.list[i + 1];
  const howSteps = plain(m.body);
  return (
    <div className="wrap mission" style={{ paddingBlock: 20 }}>
      <JsonLd
        data={[
          {
            '@type': 'HowTo',
            name: `${m.title} (${d.game.name})`,
            url: abs(`${guidePath(d.g)}/m/${m.slug}`),
            step: howSteps.slice(0, 100).map((t, n) => ({ '@type': 'HowToStep', position: n + 1, text: t })),
          },
          breadcrumbs([
            [d.game.name, `/games/${d.game.id}`],
            [d.g.title, guidePath(d.g)],
            [m.title, `${guidePath(d.g)}/m/${m.slug}`],
          ]),
        ]}
      />
      <div className="crumb">
        <Link href={`/games/${d.game.id}`}>{d.game.name}</Link> / <Link href={guidePath(d.g)}>{d.g.title}</Link>
      </div>
      <h1 style={{ margin: '6px 0 4px' }}>{m.title}</h1>
      <p className="mute" style={{ margin: 0 }}>
        Part {i + 1} of {d.list.length} · {m.steps} step{m.steps === 1 ? '' : 's'}
        {d.author ? (
          <>
            {' '}
            · by <Link href={`/u/${encodeURIComponent(d.author)}`}>{d.author}</Link>
          </>
        ) : null}
      </p>
      <p className="note" style={{ margin: '12px 0' }}>
        Tick steps and keep your progress in the <Link href={`${guidePath(d.g)}#s-${m.slug}`}>full guide</Link>.
      </p>
      <article className="doc readonly" dangerouslySetInnerHTML={{ __html: r.html }} />
      <nav className="mnav" aria-label="Other parts">
        {prev ? (
          <Link className="btn" href={`${guidePath(d.g)}/m/${prev.slug}`}>
            ← {prev.title}
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link className="btn pri" href={`${guidePath(d.g)}/m/${next.slug}`}>
            {d.g.spoiler_free ? 'Next part' : next.title} →
          </Link>
        ) : (
          <Link className="btn pri" href={guidePath(d.g)}>
            Back to the full guide
          </Link>
        )}
      </nav>
    </div>
  );
}
