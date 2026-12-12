import type { SupabaseClient } from '@supabase/supabase-js';
import type { SubscriptionInfo } from './subscription';

export async function paidAccess(db: SupabaseClient, userId: string, strict = false): Promise<SubscriptionInfo | null> {
    const providers = ['cashtiger_subscriptions', 'subscriptions'] as const;
    const results = await Promise.all(providers.map(table => db.from(table)
        .select('status, variant_id, renews_at, ends_at')
        .eq('user_id', userId)
        .in('status', ['active', 'on_trial', 'cancelled'])
        .order(table === 'subscriptions' ? 'created_at' : 'updated_at', { ascending: false })));
    for (const [index, result] of results.entries()) {
        const row = result.data?.find(sub => sub.ends_at ? Date.parse(sub.ends_at) > Date.now() : sub.status !== 'cancelled');
        if (row) return {
            provider: index === 0 ? 'stripe' : 'legacy', isActive: true, status: row.status,
            variantId: row.variant_id, renewsAt: row.renews_at, endsAt: row.ends_at,
        };
    }
    if (strict && results.some(result => result.error)) throw new Error('Subscription lookup failed');
    return null;
}
