// "Written on HundroRun": a small badge image writers put in Twitch panels, Discord, forum signatures and READMEs.
// 640×200 (a Twitch panel is 320 wide, so it stays sharp on phones). Always links back from where it's placed.
import { ImageResponse } from 'next/og';
import { anonDb, loadFonts, picture } from '@/lib/og';
import { guideIdFrom } from '@/lib/guide-url';
import { shortGame } from '@/lib/seo';
import { TYPES } from '@/lib/format';
import type { GuideType } from '@/lib/types';

export async function GET(_req: Request, ctx: RouteContext<'/guides/[id]/badge'>) {
  const db = anonDb();
  const id = await guideIdFrom(db, (await ctx.params).id);
  const { data: g } = id ? await db.from('guides').select('title,type,check_count,status,author:profiles(username),game:games(name,cover_url)').eq('id', id).eq('status', 'published').maybeSingle() : { data: null };
  const game = (g?.game as unknown as { name: string; cover_url: string | null } | null) || null;
  const author = (g?.author as unknown as { username: string } | null)?.username || '';
  const t = g ? TYPES[g.type as GuideType] : null;
  const accent = t?.c || '#ff5a1f';
  const cover = g ? await picture(game?.cover_url, 150, 200) : '';
  const title = g ? (game ? `${shortGame(game.name)} ${t?.label || ''} guide`.replace(/\s+/g, ' ') : g.title) : 'Walkthroughs written by players';
  const sub = g ? [`${g.check_count} steps`, author ? `by ${author}` : ''].filter(Boolean).join(' · ') : 'hundrorun.com';
  const fonts = await loadFonts();
  const res = new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: '#11161c', color: '#fff', fontFamily: 'Archivo', borderRadius: 24, overflow: 'hidden' }}>
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element -- rendered into a PNG, not a page
          <img src={cover} width={150} height={200} alt="" style={{ width: 150, height: 200, objectFit: 'cover' }} />
        ) : null}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '0 30px', borderLeft: `8px solid ${accent}` }}>
          <div style={{ display: 'flex', fontSize: 22, fontWeight: 800, letterSpacing: 2, color: '#ff5a1f' }}>WRITTEN ON HUNDRORUN</div>
          <div style={{ display: 'flex', fontSize: title.length > 26 ? 34 : 42, fontWeight: 800, lineHeight: 1.1, marginTop: 8 }}>{title.length > 44 ? title.slice(0, 43) + '…' : title}</div>
          <div style={{ display: 'flex', fontSize: 24, color: '#9aa6b1', marginTop: 10 }}>{sub}</div>
        </div>
      </div>
    ),
    { width: 640, height: 200, fonts: fonts.length ? fonts : undefined },
  );
  res.headers.set('Cache-Control', 'public, max-age=3600, s-maxage=86400');
  return res;
}
