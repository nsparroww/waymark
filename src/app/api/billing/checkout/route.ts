// POST /api/billing/checkout → { url } of a Stripe Checkout page for the membership.
import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/supabase/server';
import { billingReady, stripe } from '@/lib/billing';

export async function POST(request: Request) {
  const { sb, user } = await currentUser();
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  if (!billingReady()) return NextResponse.json({ error: 'Memberships are not open yet.' }, { status: 503 });
  const origin = new URL(request.url).origin;
  const { data: bill } = await sb.from('billing').select('stripe_customer_id').eq('user_id', user.id).maybeSingle();
  try {
    const session = await stripe().checkout.sessions.create({
      mode: 'subscription',
      line_items: [{ price: process.env.STRIPE_PRICE_ID!.trim(), quantity: 1 }],
      client_reference_id: user.id,
      ...(bill?.stripe_customer_id ? { customer: bill.stripe_customer_id } : { customer_email: user.email }),
      subscription_data: { metadata: { user_id: user.id } },
      allow_promotion_codes: true,
      success_url: `${origin}/membership?welcome=1`,
      cancel_url: `${origin}/membership`,
    });
    return NextResponse.json({ url: session.url });
  } catch (e) {
    console.error('checkout failed', e);
    return NextResponse.json({ error: 'Checkout could not start. Try again in a minute.' }, { status: 502 });
  }
}
