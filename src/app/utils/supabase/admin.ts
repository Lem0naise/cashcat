import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Supabase admin client — uses the SERVICE ROLE KEY.
 * NEVER expose this to the client. Only import from server-side code
 * (Server Actions, API Routes, server components).
 *
 * Lazily initialized so Docker / CI builds never require runtime secrets
 * at module evaluation time.
 */
let cachedClient: SupabaseClient | null = null;

function getClient(): SupabaseClient {
    if (!cachedClient) {
        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

        if (!supabaseUrl || !supabaseServiceKey) {
            throw new Error(
                'Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variable.'
            );
        }

        cachedClient = createClient(supabaseUrl, supabaseServiceKey, {
            auth: {
                autoRefreshToken: false,
                persistSession: false,
            },
        });
    }
    return cachedClient;
}

export const adminClient: SupabaseClient = new Proxy({} as SupabaseClient, {
    get(_target, prop, receiver) {
        const client = getClient();
        const value = Reflect.get(client, prop, receiver);
        return typeof value === 'function' ? value.bind(client) : value;
    },
});
