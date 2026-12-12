import type Stripe from 'stripe';
import { adminClient } from '@/app/utils/supabase/admin';
import { stripeClient, verifyReference, product } from '@/lib/cashtiger';
import { trackServerEvent } from '@/lib/analytics';

const ok = () => Response.json({ received: true });
const iso = (seconds: number | null) => seconds ? new Date(seconds * 1000).toISOString() : null;

export async function POST(request: Request) {
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!secret || !process.env.STRIPE_SECRET_KEY) return new Response(null, { status: 503 });
    const stripe = stripeClient();
    let event: Stripe.Event;
    try {
        event = stripe.webhooks.constructEvent(await request.text(), request.headers.get('stripe-signature') ?? '', secret);
    } catch {
        return new Response(null, { status: 400 });
    }
    let id: string;
    let owner: string | null = null;
    switch (event.type) {
        case 'checkout.session.completed': {
            const session = event.data.object;
            if (session.mode !== 'subscription' || typeof session.subscription !== 'string' ||
                typeof session.payment_link !== 'string') return ok();
            owner = verifyReference(session.client_reference_id ?? '', session.payment_link, secret);
            if (!owner) {
                trackServerEvent('stripe_checkout_unlinked', {}, '/api/webhooks/stripe');
                return ok();
            }
            id = session.subscription;
            break;
        }
        case 'customer.subscription.updated':
        case 'customer.subscription.deleted':
        case 'customer.subscription.paused':
        case 'customer.subscription.resumed':
            id = event.data.object.id;
            break;
        default: return ok();
    }

    try {
        const table = adminClient.from('cashtiger_subscriptions');
        const { data: previous, error } = await table.select('user_id,status,updated_at').eq('subscription_id', id).maybeSingle();
        if (error) throw error;
        // Only signed checkouts establish ownership. Earlier updates are covered by the live read below.
        if (!previous && !owner) return ok();
        if (owner && previous && previous.user_id !== owner) throw new Error('Ownership conflict');
        const sub = await stripe.subscriptions.retrieve(id);
        const item = sub.items.data.find(i => i.price.product === product);
        if (!item && !previous) return ok();
        const end = sub.cancel_at ?? (sub.cancel_at_period_end ? item?.current_period_end : null);
        const status = !item ? 'inactive' : sub.status === 'trialing' ? 'on_trial'
            : sub.status === 'canceled' ? 'cancelled' : sub.status;
        const row = {
            status, variant_id: item?.price.id ?? '',
            renews_at: end || !item || !['active', 'on_trial'].includes(status) ? null : iso(item.current_period_end),
            ends_at: iso(sub.ended_at ?? end ?? null),
            updated_at: new Date().toISOString(),
        };
        // A racing delivery must reload current Stripe state on retry.
        const saved = previous
            ? await table.update(row).eq('subscription_id', id).eq('updated_at', previous.updated_at).select('subscription_id').single()
            : await table.insert({ ...row, subscription_id: id, user_id: owner });
        if (saved.error) throw saved.error;
        if (previous?.status !== status) {
            trackServerEvent('stripe_subscription_status', { status }, '/api/webhooks/stripe');
        }
        return ok();
    } catch {
        return new Response(null, { status: 500 });
    }
}
