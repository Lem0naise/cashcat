# CashTiger billing

## Release checklist

1. Rotate the restricted key shared in chat. Store the replacement as runtime-only `STRIPE_SECRET_KEY`. Grant read access to Payment Links (including line items) and Subscriptions. Stripe hosts checkout so no publishable key is needed.
2. Confirm both [Payment Links](https://dashboard.stripe.com/payment-links) use Managed Payments, quantity one, GBP and product `prod_VnWm2hJlH00Frg`. The expected plans are £2.99 monthly and £29.99 yearly. Set both completion redirects to `https://cashcat.app/account`. If Managed Payments was off at creation, create replacement links and update `src/lib/cashtiger.ts`. [Stripe setup guide](https://docs.stripe.com/payments/managed-payments/use-payment-links)
3. Run `supabase/migrations/20261215_cashtiger.sql` once in Supabase. It creates a separate table for Stripe. Keep the existing subscriptions table and Lemon Squeezy webhook for legacy subscribers.
4. Register a Stripe snapshot webhook at `https://cashcat.app/api/webhooks/stripe` for `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`, `customer.subscription.paused` and `customer.subscription.resumed`. Store that endpoint's signing secret as runtime-only `STRIPE_WEBHOOK_SECRET` before enabling checkout. Keep test and live credentials separate.
5. Deploy when authorised. Verify the endpoint receives signed events and returns 200. Use a regular account without founder access to test activation. For a sandbox test, substitute sandbox product and links in an isolated checkout and use a separate database and Stripe test credentials.
6. Confirm that the account page shows the renewal or end date. Check that scheduled cancellation keeps access until paid time expires and immediate cancellation removes it.

## Account linking

Start checkout from the app. CashCat signs the signed-in user's ID and Payment Link ID in the [client reference](https://docs.stripe.com/payment-links/url-parameters). A direct purchase through a bare URL cannot be assigned automatically. Investigate the Umami event `stripe_checkout_unlinked` against Stripe checkout records and verify ownership before manual reconciliation. Rotating the webhook secret invalidates references from already-open checkout pages.

Stripe Managed Payments customers manage their subscriptions through [Link](https://link.com). Existing Lemon Squeezy subscriptions continue with their original provider. No customer or card data is migrated.
