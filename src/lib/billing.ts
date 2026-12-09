import 'server-only';
// Stripe memberships: checkout, the billing portal, and the webhook that turns profiles.is_paid on and off.
import Stripe from 'stripe';
import { createClient } from '@supabase/supabase-js';

/** Subscription states that count as a paying member. past_due keeps access while Stripe retries the card. */
const PAID_STATUSES = new Set<string>(['active', 'trialing', 'past_due']);

export const billingReady = () => !!(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_ID);

let client: Stripe | null = null;
export function stripe(): Stripe {
  if (!process.env.STRIPE_SECRET_KEY) throw new Error('STRIPE_SECRET_KEY is not set');
  client ??= new Stripe(process.env.STRIPE_SECRET_KEY);
  return client;
}

/** Server-only database client that bypasses row security, for the webhook. */
export function adminDb() {
  if (!process.env.SUPABASE_SECRET_KEY) throw new Error('SUPABASE_SECRET_KEY is not set');
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
}

/** The membership price as shown to people, e.g. "$4.99 a month", or null when it cannot be read. */
export async function priceLabel(): Promise<string | null> {
  if (!billingReady()) return null;
  try {
    const p = await stripe().prices.retrieve(process.env.STRIPE_PRICE_ID!);
    if (p.unit_amount == null) return null;
    const amount = new Intl.NumberFormat('en', { style: 'currency', currency: p.currency.toUpperCase() }).format(p.unit_amount / 100);
    const every = p.recurring ? (p.recurring.interval_count > 1 ? ` every ${p.recurring.interval_count} ${p.recurring.interval}s` : ` a ${p.recurring.interval}`) : '';
    return amount + every;
  } catch {
    return null;
  }
}

const idOf = (x: string | { id: string } | null | undefined) => (typeof x === 'string' ? x : x?.id) || null;

/** Records a subscription's state for a user and sets their paid flag to match. */
export async function syncSubscription(userId: string, customerId: string, sub: Pick<Stripe.Subscription, 'id' | 'status'> | null) {
  const db = adminDb();
  const status = sub?.status || 'none';
  const { error } = await db.from('billing').upsert({ user_id: userId, stripe_customer_id: customerId, subscription_id: sub?.id || null, status, updated_at: new Date().toISOString() });
  if (error) throw new Error('billing upsert: ' + error.message);
  const { error: e2 } = await db.from('profiles').update({ is_paid: PAID_STATUSES.has(status) }).eq('id', userId);
  if (e2) throw new Error('profiles update: ' + e2.message);
}

/** Handles one verified Stripe event. Unknown events are ignored. */
export async function handleStripeEvent(event: Stripe.Event) {
  if (event.type === 'checkout.session.completed') {
    const s = event.data.object;
    const userId = s.client_reference_id;
    const customerId = idOf(s.customer);
    const subId = idOf(s.subscription);
    if (!userId || !customerId) return;
    const sub = subId ? await stripe().subscriptions.retrieve(subId) : null;
    await syncSubscription(userId, customerId, sub);
    return;
  }
  if (event.type === 'customer.subscription.created' || event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
    const sub = event.data.object;
    const customerId = idOf(sub.customer);
    if (!customerId) return;
    let userId = sub.metadata?.user_id || null;
    if (!userId) {
      const { data } = await adminDb().from('billing').select('user_id').eq('stripe_customer_id', customerId).maybeSingle();
      userId = data?.user_id || null;
    }
    if (!userId) return; // checkout.session.completed links the customer first
    await syncSubscription(userId, customerId, sub);
  }
}
