'use server';

import { createClient } from '@/app/utils/supabase/server';
import { randomBytes, createHash } from 'crypto';
import type { ApiKeyScope } from '@/lib/auth-api';

export type ApiKey = {
    id: string;
    name: string;
    key_prefix: string;
    scope: ApiKeyScope;
    last_used_at: string | null;
    created_at: string;
};

export type CreateApiKeyResult = {
    key: string; // The raw key, shown only once
    apiKey: ApiKey;
    error?: string;
};

export async function createApiKey(
    name: string,
    scope: ApiKeyScope = 'read_write'
): Promise<CreateApiKeyResult | { error: string }> {
    const supabase = await createClient();

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
        return { error: 'Unauthorized' };
    }

    const normalizedScope: ApiKeyScope = scope === 'read' ? 'read' : 'read_write';

    // 1. Generate secure random key
    const rawBytes = randomBytes(32);
    const rawKeyBase64 = rawBytes.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
    const key = `cc_live_${rawKeyBase64}`;

    // 2. Hash the key for storage
    const keyHash = createHash('sha256').update(key).digest('hex');
    const keyPrefix = key.substring(0, 15);

    // 3. Insert into DB (with fallback if scope column migration hasn't run yet)
    const { data, error } = await (supabase
        .from('api_keys' as any)
        .insert({
            user_id: user.id,
            name: name.trim(),
            key_prefix: keyPrefix,
            key_hash: keyHash,
            scope: normalizedScope,
        })
        .select('id, name, key_prefix, scope, last_used_at, created_at')
        .single());

    if (error) {
        if (error.message && error.message.toLowerCase().includes('scope')) {
            const fallback = await (supabase
                .from('api_keys' as any)
                .insert({
                    user_id: user.id,
                    name: name.trim(),
                    key_prefix: keyPrefix,
                    key_hash: keyHash,
                })
                .select('id, name, key_prefix, last_used_at, created_at')
                .single());

            if (fallback.error || !fallback.data) {
                console.error('Error creating API key:', fallback.error);
                return { error: 'Failed to create API key' };
            }

            return {
                key,
                apiKey: { ...(fallback.data as any), scope: 'read_write' } as ApiKey,
            };
        }

        console.error('Error creating API key:', error);
        return { error: 'Failed to create API key' };
    }

    return {
        key,
        apiKey: {
            ...(data as any),
            scope: (data as any).scope ?? normalizedScope,
        } as ApiKey,
    };
}

export async function revokeApiKey(id: string): Promise<{ success: boolean; error?: string }> {
    const supabase = await createClient();

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
        return { success: false, error: 'Unauthorized' };
    }

    const { error } = await (supabase
        .from('api_keys' as any)
        .delete()
        .eq('id', id)
        .eq('user_id', user.id));

    if (error) {
        console.error('Error revoking API key:', error);
        return { success: false, error: 'Failed to revoke API key' };
    }

    return { success: true };
}

export async function getApiKeys(): Promise<{ data?: ApiKey[]; error?: string }> {
    const supabase = await createClient();

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
        return { error: 'Unauthorized' };
    }

    const { data, error } = await (supabase
        .from('api_keys' as any)
        .select('id, name, key_prefix, scope, last_used_at, created_at')
        .order('created_at', { ascending: false }));

    if (error) {
        if (error.message && error.message.toLowerCase().includes('scope')) {
            const fallback = await (supabase
                .from('api_keys' as any)
                .select('id, name, key_prefix, last_used_at, created_at')
                .order('created_at', { ascending: false }));
            if (fallback.error) {
                return { error: 'Failed to fetch API keys' };
            }
            return {
                data: ((fallback.data as any[]) || []).map((row) => ({
                    ...row,
                    scope: 'read_write' as ApiKeyScope,
                })),
            };
        }
        return { error: 'Failed to fetch API keys' };
    }

    return {
        data: ((data as any[]) || []).map((row) => ({
            ...row,
            scope: (row.scope === 'read' ? 'read' : 'read_write') as ApiKeyScope,
        })),
    };
}
