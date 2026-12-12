import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import Stripe from 'stripe';
import { reference, product, matchesPlan, verifyReference } from '@/lib/cashtiger';
import { POST } from './route';

const { retrieve, insert, update, previous } = vi.hoisted(() => ({
    retrieve: vi.fn(), insert: vi.fn(), update: vi.fn(), previous: vi.fn(),
}));
vi.mock('@/lib/cashtiger', async original => {
    const actual = await original<typeof import('@/lib/cashtiger')>();
    return { ...actual, stripeClient: () => ({
        webhooks: new Stripe('sk_test_fake').webhooks, subscriptions: { retrieve },
    }) };
});
vi.mock('@/app/utils/supabase/admin', () => ({ adminClient: { from: () => ({
    select() { return this; }, eq() { return this; }, maybeSingle: previous, insert,
    update(row: unknown) { update(row); return this; }, single: async () => ({ error: null }),
}) } }));
vi.mock('@/lib/analytics', () => ({ trackServerEvent: vi.fn() }));
const secret = 'whsec_test';
const user = '12345678-1234-1234-1234-123456789abc';
const link = 'plink_fake';
const session = { mode: 'subscription', subscription: 'sub_x', payment_link: link, client_reference_id: reference(user, link, secret) };
const subscription = { status: 'active', items: { data: [{ current_period_end: 2000000000, price: { product, id: 'price_a' } }] } };
function send(object: object, type = 'checkout.session.completed', signingKey = secret) {
    const payload = JSON.stringify({ type, data: { object } });
    const sig = Stripe.webhooks.generateTestHeaderString({ payload, secret: signingKey });
    return POST(new Request('https://cashcat.app/api/webhooks/stripe', {
        method: 'POST', body: payload, headers: { 'stripe-signature': sig },
    }));
}
beforeEach(() => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_fake');
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', secret);
    previous.mockResolvedValue({ data: null });
    retrieve.mockResolvedValue(subscription);
    insert.mockResolvedValue({ error: null });
});
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });
it('accepts only the correct GBP recurring prices', () => {
    const price = { product, currency: 'gbp', unit_amount: 299, recurring: { interval_count: 1, interval: 'month' } } as Stripe.Price;
    expect(matchesPlan(price, 'month')).toBe(true);
    expect(matchesPlan(price, 'year')).toBe(false);
    expect(matchesPlan({ ...price, currency: 'usd' }, 'month')).toBe(false);
    expect(matchesPlan({ ...price, unit_amount: 2999, recurring: { ...price.recurring!, interval: 'year' } }, 'year')).toBe(true);
});
it('rejects forged events and altered checkout references', async () => {
    expect((await send(session, undefined, 'wrong')).status).toBe(400);
    expect(verifyReference(session.client_reference_id, 'other', secret)).toBeNull();
    await send({ ...session, client_reference_id: user });
    expect(retrieve).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
});
it('links checkout to its signed user and refreshes retries without inserting twice', async () => {
    expect((await send(session)).status).toBe(200);
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ user_id: user, status: 'active', subscription_id: 'sub_x' }));
    previous.mockResolvedValue({ data: { user_id: user, status: 'active' } });
    await send(session);
    expect(insert).toHaveBeenCalledTimes(1);
    retrieve.mockResolvedValue({ ...subscription, cancel_at_period_end: true });
    await send({ id: 'sub_x' }, 'customer.subscription.updated');
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'active', renews_at: null, ends_at: new Date(2000000000000).toISOString() }));
    retrieve.mockResolvedValue({ ...subscription, status: 'canceled', ended_at: 1000 });
    await send({ id: 'sub_x' }, 'customer.subscription.deleted');
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'cancelled' }));
});
it('ignores unrelated products and asks Stripe to retry failed writes', async () => {
    retrieve.mockResolvedValueOnce({ items: { data: [] } });
    await send(session);
    expect(insert).not.toHaveBeenCalled();
    insert.mockResolvedValueOnce({ error: {} });
    expect((await send(session)).status).toBe(500);
});
