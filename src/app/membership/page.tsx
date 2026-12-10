import type { Metadata } from 'next';
import Link from 'next/link';
import { currentUser } from '@/lib/supabase/server';
import { canReview } from '@/lib/review';
import { billingStatus } from '@/lib/billing';
import MemberButton from './MemberButton';

export const metadata: Metadata = { title: 'Membership' };

export default async function Membership(props: PageProps<'/membership'>) {
  const sp = await props.searchParams;
  const { sb, user } = await currentUser();
  const [paid, billing, bill] = await Promise.all([
    user ? canReview(sb, user.id) : false,
    billingStatus(),
    user ? sb.from('billing').select('stripe_customer_id, status').eq('user_id', user.id).maybeSingle().then((r) => r.data) : null,
  ]);
  const open = billing.state === 'ok';
  const price = billing.price;

  return (
    <div className="wrap member" style={{ paddingBlock: 28, maxWidth: 720 }} data-billing={`${billing.state} ${billing.why}`}>
      <h1 style={{ margin: '0 0 6px' }}>HundroRun membership</h1>
      <p className="mute" style={{ margin: '0 0 18px' }}>
        Support the site and get an AI editor for your guides.
      </p>

      {sp.welcome && paid ? (
        <p className="mem-ok" role="status">
          🎉 Welcome aboard. Your membership is active and “✨ Review my guide” is unlocked.
        </p>
      ) : sp.welcome ? (
        <p className="mem-ok" role="status">
          Thanks! Your payment went through. It can take a few seconds to unlock, so refresh this page if it still shows as not active.
        </p>
      ) : null}

      <section className="mem-card">
        <h2>✨ Review my guide</h2>
        <ul>
          <li>An AI editor reads your whole guide and says where it could be better.</li>
          <li>Typos and grammar, with a one-tap fix.</li>
          <li>Steps that are hard to follow, missing info, missables and structure.</li>
          <li>Speedrun routes are checked on run card, splits and tricks. 100% guides on missables, counts and locations.</li>
        </ul>
        {price ? <p className="mem-price">{price}</p> : null}

        {!user ? (
          <Link className="btn pri" href="/login?next=%2Fmembership">
            Sign in to join
          </Link>
        ) : paid ? (
          <div style={{ display: 'grid', gap: 10 }}>
            <p style={{ margin: 0 }}>
              <b>Your membership is active.</b> Open any of your guides in Play mode and tap “✨ Review my guide”.
            </p>
            {bill?.stripe_customer_id ? <MemberButton kind="portal" label="Manage membership" className="btn" /> : null}
          </div>
        ) : open ? (
          <div style={{ display: 'grid', gap: 10 }}>
            <MemberButton kind="checkout" label="Become a member" />
            <p className="mute small" style={{ margin: 0 }}>
              Payments are handled by Stripe. Cancel any time.
            </p>
            {bill?.stripe_customer_id ? <MemberButton kind="portal" label="Manage billing" className="linkbtn" /> : null}
          </div>
        ) : (
          <p className="mute" style={{ margin: 0 }}>
            Memberships open soon.
          </p>
        )}
      </section>
    </div>
  );
}
