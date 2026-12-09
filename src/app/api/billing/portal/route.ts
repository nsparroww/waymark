// POST /api/billing/portal → { url } of the Stripe billing portal, to change the card or cancel.
import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/supabase/server';
import { billingReady, stripe } from '@/lib/billing';

export async function POST(request: Request) {
  const { sb, user } = await currentUser();
  if (!user) return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  if (!billingReady()) return NextResponse.json({ error: 'Memberships are not open yet.' }, { status: 503 });
  const { data: bill } = await sb.from('billing').select('stripe_customer_id').eq('user_id', user.id).maybeSingle();
  if (!bill?.stripe_customer_id) return NextResponse.json({ error: 'There is no membership on this account to manage.' }, { status: 404 });
  try {
    const s = await stripe().billingPortal.sessions.create({ customer: bill.stripe_customer_id, return_url: new URL('/membership', request.url).toString() });
    return NextResponse.json({ url: s.url });
  } catch (e) {
    console.error('portal failed', e);
    return NextResponse.json({ error: 'The billing page could not open. Try again in a minute.' }, { status: 502 });
  }
}
