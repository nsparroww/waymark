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
  client ??= new Stripe(process.env.STRIPE_SECRET_KEY.trim());
  return client;
}

/** Server-only database client that bypasses row security, for the webhook. */
export function adminDb() {
  if (!process.env.SUPABASE_SECRET_KEY) throw new Error('SUPABASE_SECRET_KEY is not set');
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
}

/** What /membership can say about billing: off (keys missing), error (Stripe refused) or the price label.
 * `why` names the problem without secrets (key mode, price id kind, Stripe error code), for setup checks. */
export async function billingStatus(): Promise<{ state: 'off' | 'error' | 'ok'; price: string | null; why: string }> {
  const key = process.env.STRIPE_SECRET_KEY || '';
  const priceId = process.env.STRIPE_PRICE_ID || '';
  const shape = `key=${key ? key.slice(0, key.indexOf('_', 3) + 1 || 3) : 'missing'} price=${priceId ? priceId.slice(0, priceId.indexOf('_') + 1 || 4) : 'missing'}`;
  if (!billingReady()) return { state: 'off', price: null, why: shape };
  try {
    const p = await stripe().prices.retrieve(priceId.trim());
    if (p.unit_amount == null) return { state: 'error', price: null, why: `${shape} no-fixed-amount` };
    const amount = new Intl.NumberFormat('en', { style: 'currency', currency: p.currency.toUpperCase() }).format(p.unit_amount / 100);
    const every = p.recurring ? (p.recurring.interval_count > 1 ? ` every ${p.recurring.interval_count} ${p.recurring.interval}s` : ` a ${p.recurring.interval}`) : '';
    return { state: 'ok', price: amount + every, why: `${shape} ok${p.active ? '' : ' inactive'}${p.recurring ? '' : ' one-time'}` };
  } catch (e) {
    const code = e instanceof Stripe.errors.StripeError ? e.code || e.type : 'unknown';
    console.error('stripe price lookup failed', code, e instanceof Error ? e.message : e);
    return { state: 'error', price: null, why: `${shape} ${code}` };
  }
}

/** The membership price as shown to people, e.g. "$4.99 a month", or null when it cannot be read. */
export async function priceLabel(): Promise<string | null> {
  return (await billingStatus()).price;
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
