import Stripe from 'stripe';
import { createHmac, timingSafeEqual } from 'node:crypto';

export const product = 'prod_VnWm2hJlH00Frg';
const plans = {
    month: { amount: 299, url: 'https://buy.stripe.com/6oUaEZ0ktew96LneVLbV602' },
    year: { amount: 2999, url: 'https://buy.stripe.com/eVq14pd7f5ZD1r34h7bV603' },
};
export type Plan = keyof typeof plans;

export function stripeClient() {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key || !process.env.STRIPE_WEBHOOK_SECRET) throw new Error('Missing Stripe configuration');
    return new Stripe(key, { timeout: 8000, maxNetworkRetries: 1 });
}

export function matchesPlan(price: Stripe.Price | null, plan: Plan) {
    return price?.product === product && price.currency === 'gbp' &&
        price.unit_amount === plans[plan].amount && price.recurring?.interval === plan &&
        price.recurring.interval_count === 1;
}

// Stripe echoes this URL parameter in checkout.session.completed. Never trust a bare user ID.
export function reference(userId: string, linkId: string, secret: string) {
    return userId + '_' + createHmac('sha256', secret).update('cashtiger:' + linkId + ':' + userId).digest('hex');
}

export function verifyReference(value: string, linkId: string, secret: string) {
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}_[0-9a-f]{64}$/.test(value)) return null;
    const userId = value.slice(0, 36);
    return timingSafeEqual(Buffer.from(value), Buffer.from(reference(userId, linkId, secret))) ? userId : null;
}

export async function checkoutLink(userId: string, plan: Plan) {
    const stripe = stripeClient();
    const url = new URL(plans[plan].url);
    for await (const link of stripe.paymentLinks.list({ active: true, limit: 100 })) {
        if (link.url !== url.href) continue;
        if (!link.managed_payments?.enabled) throw new Error('Managed Payments is disabled');
        const items = await stripe.paymentLinks.listLineItems(link.id, { limit: 2 });
        if (items.data.length !== 1 || items.data[0].quantity !== 1 || !matchesPlan(items.data[0].price, plan)) {
            throw new Error('Unexpected CashTiger price');
        }
        url.searchParams.set('client_reference_id', reference(userId, link.id, process.env.STRIPE_WEBHOOK_SECRET!));
        return url.href;
    }
    throw new Error('Payment Link unavailable');
}
