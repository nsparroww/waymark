// POST /api/billing/webhook: Stripe tells us when a membership starts, changes or ends.
import { NextResponse } from 'next/server';
import { handleStripeEvent, stripe } from '@/lib/billing';

export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  const sig = request.headers.get('stripe-signature');
  if (!secret || !sig) return NextResponse.json({ error: 'not configured' }, { status: 400 });
  const raw = await request.text();
  let event;
  try {
    event = await stripe().webhooks.constructEventAsync(raw, sig, secret);
  } catch {
    return NextResponse.json({ error: 'bad signature' }, { status: 400 });
  }
  try {
    await handleStripeEvent(event);
  } catch (e) {
    // a 500 makes Stripe retry later
    console.error('stripe webhook failed', event.type, e);
    return NextResponse.json({ error: 'failed' }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
