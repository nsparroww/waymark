// One-click unsubscribe from the weekly email. GET shows a button (so link scanners in mail apps
// don't unsubscribe people by opening the link); POST, from that button or the mail app's own
// unsubscribe (List-Unsubscribe-Post), turns the email off.
import { adminDb } from '@/lib/billing';
import { tokenOk } from '@/lib/digest';
import { esc } from '@/lib/format';

const page = (body: string, status = 200) =>
  new Response(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Weekly email · HundroRun</title></head><body style="font:17px/1.5 -apple-system,'Segoe UI',sans-serif;max-width:520px;margin:48px auto;padding:0 20px;color:#11161c"><p style="font-weight:800;color:#ff5a1f">HundroRun</p>${body}</body></html>`, {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8' },
  });

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const u = q.get('u') || '',
    t = q.get('t') || '';
  if (!tokenOk(u, t)) return page('<p>This unsubscribe link is not valid. You can turn the weekly email off in your <a href="/inbox">inbox</a>.</p>', 400);
  return page(`<h1 style="font-size:24px">Stop the weekly email?</h1><p>You won’t get “new from writers you follow” emails any more. You can turn them back on in your inbox.</p><form method="post" action="?u=${esc(encodeURIComponent(u))}&amp;t=${esc(t)}"><button type="submit" style="font:inherit;font-weight:700;padding:10px 18px;border:0;border-radius:10px;background:#ff5a1f;color:#1a0a03;cursor:pointer">Unsubscribe</button></form>`);
}

export async function POST(req: Request) {
  const q = new URL(req.url).searchParams;
  const u = q.get('u') || '',
    t = q.get('t') || '';
  if (!tokenOk(u, t)) return page('<p>This unsubscribe link is not valid.</p>', 400);
  const { error } = await adminDb().from('profiles').update({ digest_email: false }).eq('id', u);
  if (error) return page('<p>Something went wrong. Please try again, or turn the email off in your <a href="/inbox">inbox</a>.</p>', 500);
  return page('<h1 style="font-size:24px">Unsubscribed</h1><p>You won’t get the weekly email any more. <a href="/">Back to HundroRun</a></p>');
}
