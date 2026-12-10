import { anonDb, SITE } from './site';
import { guideIdFrom, guidePath } from '@/lib/guide-url';

type Item = { title: string; link: string; guid: string; date: string; text: string };
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const abs = (p: string) => new URL(p, SITE).toString();

function rss(title: string, link: string, description: string, self: string, items: Item[]) {
  const body = items
    .map(
      (i) => `<item><title>${esc(i.title)}</title><link>${esc(i.link)}</link><guid isPermaLink="false">${esc(i.guid)}</guid><pubDate>${new Date(i.date).toUTCString()}</pubDate><description>${esc(i.text)}</description></item>`,
    )
    .join('');
  const xml = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>${esc(title)}</title><link>${esc(link)}</link><description>${esc(description)}</description><language>en</language><atom:link href="${esc(self)}" rel="self" type="application/rss+xml"/>${body}</channel></rss>`;
  return new Response(xml, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8', 'Cache-Control': 'public, max-age=600, s-maxage=600' } });
}

type G = { id: string; title: string; created_at: string; updated_at: string; check_count: number; author_name?: string | null; author?: { username: string } | null; game?: { name: string } | null };
const who = (g: G) => g.author?.username || g.author_name || 'a player';

/** New guides plus the authors' "what's new" notes, newest first. Notes need migration 1500; without it the feed has new guides only. */
async function items(guideId?: string): Promise<{ items: Item[]; guide?: G }> {
  const db = anonDb();
  const cols = 'id,title,created_at,updated_at,check_count,author_name,author:profiles(username),game:games(name)';
  let gq = db.from('guides').select(cols).eq('status', 'published').order('created_at', { ascending: false }).limit(30);
  if (guideId) gq = gq.eq('id', guideId);
  let nq = db.from('guide_updates').select(`id,note,created_at,guide:guides!inner(${cols},status)`).eq('guide.status', 'published').order('created_at', { ascending: false }).limit(50);
  if (guideId) nq = nq.eq('guide_id', guideId);
  const [{ data: gs }, { data: ns }] = await Promise.all([gq, nq]);
  const out: Item[] = [];
  for (const g of (gs || []) as unknown as G[]) {
    out.push({ title: `New guide: ${g.title}`, link: abs(guidePath(g)), guid: `guide-${g.id}`, date: g.created_at, text: `${g.game?.name ? g.game.name + ' · ' : ''}${g.check_count} steps, by ${who(g)}` });
  }
  for (const n of (ns || []) as unknown as { id: string; note: string; created_at: string; guide: G }[]) {
    out.push({ title: `${n.guide.title}: ${n.note}`.slice(0, 200), link: abs(guidePath(n.guide)), guid: `update-${n.id}`, date: n.created_at, text: `${n.note} (by ${who(n.guide)})` });
  }
  out.sort((a, b) => (a.date < b.date ? 1 : -1));
  return { items: out.slice(0, 50), guide: ((gs || [])[0] as unknown as G) || undefined };
}

export async function siteFeed() {
  const { items: list } = await items();
  return rss('HundroRun: new guides and updates', abs('/'), 'New walkthroughs and what authors added to them.', abs('/feed.xml'), list);
}

export async function guideFeed(param: string) {
  const id = await guideIdFrom(anonDb(), param);
  if (!id) return new Response('Not found', { status: 404 });
  const { items: list, guide } = await items(id);
  if (!guide) return new Response('Not found', { status: 404 });
  return rss(`${guide.title} · updates`, abs(guidePath(guide)), `What ${who(guide)} adds to this guide.`, abs(`/guides/${id}/feed.xml`), list);
}
