'use server';

import { createClient } from '@/app/utils/supabase/server';
import { checkoutLink, type Plan } from '@/lib/cashtiger';
import { checkSubscription } from '@/lib/subscription';

export type CheckoutResult =
    | { success: true; checkoutUrl: string }
    | { success: false; error: string };

export async function createCheckoutAction(plan: Plan): Promise<CheckoutResult> {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { success: false, error: 'Sign in to upgrade.' };
    if (plan !== 'month' && plan !== 'year') return { success: false, error: 'Choose a billing period.' };
    try {
        if ((await checkSubscription(user.id, true)).isActive) {
            return { success: false, error: 'You already have premium access.' };
        }
        return { success: true, checkoutUrl: await checkoutLink(user.id, plan) };
    } catch (err) {
        console.error('CashTiger checkout unavailable', err instanceof Error ? err.name : 'Unknown error');
        return { success: false, error: 'Checkout is unavailable. Please try again later.' };
    }
}
