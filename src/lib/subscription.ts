import { paidAccess } from './subscription-access';
import { adminClient } from '@/app/utils/supabase/admin';

export type SubscriptionStatus =
    | 'active'
    | 'on_trial'
    | 'past_due'
    | 'unpaid'
    | 'cancelled'
    | 'expired'
    | 'paused'
    | 'inactive';

export interface SubscriptionInfo {
    provider?: 'stripe' | 'legacy';
    isActive: boolean;
    status: SubscriptionStatus | null;
    variantId: string | null;
    renewsAt: string | null;
    endsAt: string | null;
}

/**
 * Emails that always get Pro access, regardless of Supabase subscription rows.
 * Used for founders / internal testers.
 */
const FOREVER_PRO_EMAILS = new Set([
    'indigogonolan@gmail.com',
    'wilcoxjedu@gmail.com',
    'cashcat@indigonolan.com',
    'cashcat@indigo.spot',
]);

/**
 * Server-side helper to check if a user has an active CashCat Pro subscription.
 * Uses the admin client to bypass RLS — only call from server-side code.
 *
 * Founders in FOREVER_PRO_EMAILS always receive active status regardless of DB.
 *
 * @example
 * // In a Server Component:
 * const { isActive } = await checkSubscription(userId);
 */
export async function checkSubscription(userId: string, strict = false): Promise<SubscriptionInfo> {
    if (!userId) {
        return { isActive: false, status: null, variantId: null, renewsAt: null, endsAt: null };
    }

    // Resolve the user's email to check the founder list
    const { data: userData } = await adminClient.auth.admin.getUserById(userId);
    const email = userData?.user?.email ?? '';

    if (email && FOREVER_PRO_EMAILS.has(email.toLowerCase())) {
        return {
            isActive: true,
            status: 'active',
            variantId: null,
            renewsAt: null,
            endsAt: null,
        };
    }

    return await paidAccess(adminClient, userId, strict) ??
        { isActive: false, status: null, variantId: null, renewsAt: null, endsAt: null };
}
