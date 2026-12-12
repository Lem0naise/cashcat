import { expect, it, vi, afterEach } from 'vitest';
import { checkoutLink, product, verifyReference } from './cashtiger';

const { list, listLineItems } = vi.hoisted(() => ({ list: vi.fn(), listLineItems: vi.fn() }));
vi.mock('stripe', () => ({ default: class { paymentLinks = { list, listLineItems }; } }));
afterEach(() => vi.unstubAllEnvs());

it.each([
    ['month', 299, 'https://buy.stripe.com/6oUaEZ0ktew96LneVLbV602'],
    ['year', 2999, 'https://buy.stripe.com/eVq14pd7f5ZD1r34h7bV603'],
] as const)('validates the %s link before attaching a signed reference', async (plan, amount, url) => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_fake');
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', 'whsec_fake');
    const user = '00000000-0000-0000-0000-000000000001';
    const link = { id: 'plink_a', url, managed_payments: { enabled: false } };
    list.mockReturnValue([link]);
    await expect(checkoutLink(user, plan)).rejects.toThrow('Managed Payments');
    link.managed_payments.enabled = true;
    listLineItems.mockResolvedValue({ data: [{ quantity: 1, price: {
        product, currency: 'gbp', unit_amount: amount, recurring: { interval: plan, interval_count: 1 },
    } }] });
    const result = new URL(await checkoutLink(user, plan));
    expect(result.origin + result.pathname).toBe(url);
    expect(verifyReference(result.searchParams.get('client_reference_id')!, link.id, 'whsec_fake')).toBe(user);
});
