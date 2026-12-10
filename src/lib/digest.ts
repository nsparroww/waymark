import 'server-only';
// The weekly "new from writers you follow" email. Readers opt in from their inbox; /api/digest sends it
// (a Vercel cron, see vercel.json) through Resend. Needs RESEND_API_KEY, DIGEST_FROM, CRON_SECRET and
// SUPABASE_SECRET_KEY in Vercel's environment variables; without them nothing is sent.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { adminDb } from './billing';
import { followUpdates, type FollowUpdate } from './follows';
import { guidePath } from './guide-url';
import { esc } from './format';
import { SITE } from './site';

export const digestReady = () => !!(process.env.RESEND_API_KEY && process.env.DIGEST_FROM && process.env.SUPABASE_SECRET_KEY && process.env.CRON_SECRET);

/** A token for the one-click unsubscribe link, so it works without signing in. */
export function digestToken(userId: string) {
  return createHmac('sha256', process.env.CRON_SECRET || 'unset').update('digest:' + userId).digest('hex').slice(0, 32);
}
export function tokenOk(userId: string, token: string) {
  const a = Buffer.from(digestToken(userId));
  const b = Buffer.from(String(token || ''));
  return a.length === b.length && timingSafeEqual(a, b);
}
export const unsubscribeUrl = (userId: string) => `${SITE}/api/digest/unsubscribe?u=${encodeURIComponent(userId)}&t=${digestToken(userId)}`;

function render(name: string, items: FollowUpdate[], unsub: string) {
  const rows = items
    .map((u) => {
      const url = SITE + guidePath(u);
      const notes = u.notes.map((n) => `<div style="margin:4px 0;color:#11161c">📣 ${esc(n.note)}${n.added ? ` <i style="color:#5b6670">(+${n.added} steps)</i>` : ''}</div>`).join('');
      return `<tr><td style="padding:14px 0;border-bottom:1px solid #dde3e8"><a href="${url}" style="font-size:17px;font-weight:700;color:#11161c">${esc(u.title)}</a>${notes}<div style="color:#5b6670;font-size:14px;margin-top:4px">${esc(u.game)} · by ${esc(u.author)} · ${u.checks} steps</div></td></tr>`;
    })
    .join('');
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#f3f5f7;font:16px/1.45 -apple-system,'Segoe UI',sans-serif"><table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px"><table width="100%" style="max-width:560px;background:#fff;border-radius:14px;padding:24px" cellpadding="0" cellspacing="0">
<tr><td style="font-weight:800;font-size:20px;color:#ff5a1f">HundroRun</td></tr>
<tr><td style="padding:8px 0 4px;font-size:18px;color:#11161c">Hi ${esc(name)}, here’s what the writers you follow added this week.</td></tr>
${rows}
<tr><td style="padding-top:18px;font-size:13px;color:#5b6670">You get this because you turned on weekly emails in your HundroRun inbox. <a href="${unsub}" style="color:#5b6670">Unsubscribe</a> · <a href="${SITE}/inbox" style="color:#5b6670">Open your inbox</a></td></tr>
</table></td></tr></table></body></html>`;
  const text = `Hi ${name}, here's what the writers you follow added this week.\n\n${items.map((u) => `${u.title} (${u.game}, by ${u.author})\n${u.notes.map((n) => `  - ${n.note}\n`).join('')}${SITE + guidePath(u)}\n`).join('\n')}\nUnsubscribe: ${unsub}\n`;
  return { html, text };
}

async function send(to: string, subject: string, html: string, text: string, unsub: string) {
  const res = await fetch(`${process.env.RESEND_API_URL || 'https://api.resend.com'}/emails`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.DIGEST_FROM, to: [to], subject, html, text, headers: { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

/** Sends this week's email to everyone who turned it on and has something new. Returns counts for the cron log. */
export async function sendDigests() {
  if (!digestReady()) return { ready: false, sent: 0, skipped: 0, failed: 0 };
  const db = adminDb();
  const { data: people, error } = await db.from('profiles').select('id,username,digest_sent_at').eq('digest_email', true).limit(2000);
  if (error) throw new Error(error.message);
  let sent = 0,
    skipped = 0,
    failed = 0;
  for (const p of people || []) {
    try {
      const { updates } = await followUpdates(db, p.id);
      // only what changed since the last email (and was not already read in the inbox)
      const fresh = updates.filter((u) => !p.digest_sent_at || u.updated_at > p.digest_sent_at || u.notes.some((n) => n.at > p.digest_sent_at)).slice(0, 20);
      if (!fresh.length) {
        skipped++;
        continue;
      }
      const { data: au } = await db.auth.admin.getUserById(p.id);
      const email = au?.user?.email;
      if (!email) {
        skipped++;
        continue;
      }
      const unsub = unsubscribeUrl(p.id);
      const { html, text } = render(p.username, fresh, unsub);
      const subject = fresh.length === 1 ? `New in ${fresh[0].title}` : `${fresh.length} guides you follow were updated`;
      await send(email, subject, html, text, unsub);
      await db.from('profiles').update({ digest_sent_at: new Date().toISOString() }).eq('id', p.id);
      sent++;
    } catch (e) {
      failed++;
      console.error('digest', p.id, e instanceof Error ? e.message : e);
    }
  }
  return { ready: true, sent, skipped, failed };
}
