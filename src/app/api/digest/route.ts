// Weekly "new from writers you follow" email. Called by Vercel Cron (vercel.json), which sends
// "Authorization: Bearer $CRON_SECRET". Nothing happens until the email settings are in place (src/lib/digest.ts).
import { sendDigests } from '@/lib/digest';

export const maxDuration = 300;

export async function GET(req: Request) {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) return new Response('Unauthorized', { status: 401 });
  const r = await sendDigests();
  return Response.json(r);
}
