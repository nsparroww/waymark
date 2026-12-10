// Embed: a guide card (cover, title, stats) for blogs, forums and Notion pages.
import type { NextRequest } from 'next/server';
import { anonDb } from '@/lib/site';
import { esc, TYPES } from '@/lib/format';
import { mediaUrl } from '@/lib/media';
import { absFrom, embedPage, notFoundEmbed } from '@/lib/embed';
import { guideIdFrom, guidePath } from '@/lib/guide-url';

export async function GET(req: NextRequest, ctx: RouteContext<'/embed/guide/[id]'>) {
  const abs = absFrom(req.nextUrl.origin);
  const id = await guideIdFrom(anonDb(), (await ctx.params).id);
  if (!id) return notFoundEmbed();
  const { data: g } = await anonDb()
    .from('guides')
    .select('id,title,type,summary,check_count,section_count,pin_count,like_count,version,author_name,author:profiles(username),game:games(id,name,cover_url)')
    .eq('id', id)
    .eq('status', 'published')
    .maybeSingle();
  if (!g) return notFoundEmbed();
  const game = (Array.isArray(g.game) ? g.game[0] : g.game) as { id: string; name: string; cover_url: string | null } | null;
  const author = (Array.isArray(g.author) ? g.author[0] : g.author) as { username: string } | null;
  const t = TYPES[g.type as keyof typeof TYPES];
  const cover = game?.cover_url ? mediaUrl(game.cover_url) : '';
  const stat = (n: number, one: string, many: string) => (n ? `<span><b>${n}</b> ${n === 1 ? one : many}</span>` : '');
  const body = `<a class="gc" href="${abs(guidePath(g))}">${cover ? `<img src="${esc(cover.startsWith('/') ? abs(cover) : cover)}" alt="">` : ''}<div>
${t ? `<span class="badge" style="--c:${t.c}">${esc(t.label)}</span>` : ''}<h1>${esc(g.title)}</h1>
<div class="mute">${esc(game?.name || '')} · by ${esc(author?.username || g.author_name || 'a player')}</div>
<div class="st mute">${stat(g.check_count, 'step', 'steps')}${stat(g.section_count > 1 ? g.section_count : 0, 'mission', 'missions')}${stat(g.pin_count, 'map pin', 'map pins')}${stat(g.like_count, 'found it helpful', 'found it helpful')}</div>
<span class="go">Open the guide →</span></div></a>`;
  return embedPage(req.nextUrl.origin, g.title, body, req.nextUrl.searchParams.get('theme'));
}
