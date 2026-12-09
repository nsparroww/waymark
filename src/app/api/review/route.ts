// POST /api/review { guideId?, body?, title?, type?, gameId? } → an AI review for a signed-in writer:
// of their own saved guide (guideId), or of a new draft not saved yet (body + title, type, gameId).
import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/supabase/server';
import { MAX_REVIEW_CHARS, ReviewError, canReview, reviewGuide } from '@/lib/review';

export const maxDuration = 300;

// a light brake per server instance, so one tap-happy writer cannot run up the bill
const lastRun = new Map<string, number>();
const COOLDOWN_MS = 30_000;

export async function POST(request: Request) {
  const { sb, user } = await currentUser();
  if (!user) return NextResponse.json({ error: 'Sign in to review your guide.' }, { status: 401 });
  if (!(await canReview(sb, user.id))) return NextResponse.json({ error: 'AI review is for paying members.', paid: false }, { status: 402 });
  const input = (await request.json().catch(() => null)) as { guideId?: unknown; body?: unknown; title?: unknown; type?: unknown; gameId?: unknown } | null;
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  const guideId = str(input?.guideId);
  let title = str(input?.title).slice(0, 160);
  let type = str(input?.type);
  let gameId = str(input?.gameId);
  let body = typeof input?.body === 'string' ? input.body : null;

  if (guideId) {
    // a saved guide: only its writer may review it
    if (!/^[0-9a-f-]{36}$/i.test(guideId)) return NextResponse.json({ error: 'Unknown guide.' }, { status: 400 });
    const { data: g } = await sb.from('guides').select('id,title,type,body,author_id,game_id').eq('id', guideId).maybeSingle();
    if (!g || g.author_id !== user.id) return NextResponse.json({ error: 'Only the writer of this guide can review it.' }, { status: 403 });
    title = title || g.title || '';
    type = type || g.type || 'complete';
    gameId = g.game_id;
    // the editor may hold changes not saved yet: review what the writer sees
    body ??= String(g.body || '');
  }
  body ??= '';
  if (body.trim().length < 40) return NextResponse.json({ error: 'Write a little more first. There is not enough to review yet.' }, { status: 400 });
  if (body.length > MAX_REVIEW_CHARS) return NextResponse.json({ error: 'This guide is too long to review in one go.' }, { status: 413 });

  const wait = (lastRun.get(user.id) || 0) + COOLDOWN_MS - Date.now();
  if (wait > 0) return NextResponse.json({ error: `Give it ${Math.ceil(wait / 1000)} seconds before the next review.` }, { status: 429 });
  lastRun.set(user.id, Date.now());

  const { data: game } = /^[0-9a-f-]{36}$/i.test(gameId) ? await sb.from('games').select('name').eq('id', gameId).maybeSingle() : { data: null };
  try {
    const review = await reviewGuide({ title, type: type || 'complete', gameName: game?.name || '', body });
    return NextResponse.json({ review });
  } catch (e) {
    lastRun.delete(user.id);
    if (e instanceof ReviewError) return NextResponse.json({ error: e.message }, { status: 503 });
    console.error('review failed', e);
    return NextResponse.json({ error: 'The review failed. Try again in a minute.' }, { status: 500 });
  }
}
