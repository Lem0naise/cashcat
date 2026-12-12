import { createClient } from '@supabase/supabase-js';
import { createHash } from 'crypto';

export type ApiKeyScope = 'read' | 'read_write';
export type McpScope = 'mcp:read' | 'mcp:write';

let cachedAdminClient: ReturnType<typeof createClient<any>> | null = null;

export function getAdminClient() {
    if (!cachedAdminClient) {
        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
        const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
        cachedAdminClient = createClient<any>(supabaseUrl, supabaseServiceKey, {
            auth: {
                autoRefreshToken: false,
                persistSession: false,
            },
        });
    }
    return cachedAdminClient;
}

export type AuthResult =
    | {
        isValid: true;
        userId: string;
        authMethod: 'api_key' | 'oauth';
        scopes: McpScope[];
        keyScope?: ApiKeyScope;
        error?: undefined;
    }
    | {
        isValid: false;
        userId?: undefined;
        authMethod?: undefined;
        scopes?: undefined;
        keyScope?: undefined;
        error: string;
    };

function scopesForKeyScope(scope: string | null | undefined): { keyScope: ApiKeyScope; scopes: McpScope[] } {
    if (scope === 'read') {
        return { keyScope: 'read', scopes: ['mcp:read'] };
    }
    return { keyScope: 'read_write', scopes: ['mcp:read', 'mcp:write'] };
}

function parseJwtPayload(token: string): Record<string, unknown> | null {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    try {
        const json = Buffer.from(parts[1], 'base64url').toString('utf8');
        const parsed = JSON.parse(json);
        return typeof parsed === 'object' && parsed !== null ? parsed as Record<string, unknown> : null;
    } catch {
        return null;
    }
}

function extractOAuthScopes(token: string): McpScope[] {
    const payload = parseJwtPayload(token);
    const rawScope = typeof payload?.scope === 'string'
        ? payload.scope
        : typeof payload?.scp === 'string'
            ? payload.scp
            : '';

    const tokens = rawScope.split(/\s+/).filter(Boolean);
    if (tokens.includes('mcp:read') || tokens.includes('mcp:write')) {
        const result: McpScope[] = [];
        if (tokens.includes('mcp:read') || tokens.includes('mcp:write')) result.push('mcp:read');
        if (tokens.includes('mcp:write')) result.push('mcp:write');
        return result;
    }

    // Standard Supabase OAuth 2.1 tokens (e.g. openid / profile / email) grant full MCP access
    // once the user has approved the CashCat consent screen.
    return ['mcp:read', 'mcp:write'];
}

export function hasScope(auth: AuthResult, required: McpScope): boolean {
    if (!auth.isValid) return false;
    return auth.scopes.includes(required);
}

export function buildWwwAuthenticateHeader(origin: string, scope = 'openid profile email'): string {
    const normalizedOrigin = origin.replace(/\/$/, '');
    return `Bearer resource_metadata="${normalizedOrigin}/.well-known/oauth-protected-resource", scope="${scope}"`;
}

export async function verifyApiKey(request: Request): Promise<AuthResult> {
    const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return { isValid: false, error: 'Missing or malformed Authorization header' };
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
        return { isValid: false, error: 'Empty Bearer token' };
    }

    const adminClient = getAdminClient();

    // Path A: CashCat Personal API Key (cc_live_...)
    if (token.startsWith('cc_live_')) {
        const keyHash = createHash('sha256').update(token).digest('hex');

        // Query with scope; gracefully fall back if migration hasn't been applied yet
        let userId: string | null = null;
        let rawScope: string | null = null;

        const { data, error } = await (adminClient
            .from('api_keys' as any)
            .select('user_id, scope')
            .eq('key_hash', keyHash)
            .single());

        if (error) {
            if (error.message && error.message.toLowerCase().includes('scope')) {
                const fallback = await (adminClient
                    .from('api_keys' as any)
                    .select('user_id')
                    .eq('key_hash', keyHash)
                    .single());
                if (fallback.error || !fallback.data) {
                    return { isValid: false, error: 'Invalid API Key' };
                }
                userId = (fallback.data as any).user_id;
                rawScope = 'read_write';
            } else {
                return { isValid: false, error: 'Invalid API Key' };
            }
        } else if (!data) {
            return { isValid: false, error: 'Invalid API Key' };
        } else {
            userId = (data as any).user_id;
            rawScope = (data as any).scope ?? 'read_write';
        }

        if (!userId) {
            return { isValid: false, error: 'Invalid API Key' };
        }

        // Async update last_used_at (fire and forget)
        (adminClient
            .from('api_keys' as any)
            .update({ last_used_at: new Date().toISOString() })
            .eq('key_hash', keyHash))
            .then(({ error: updateErr }: { error: any }) => {
                if (updateErr) console.error('Failed to update token usage:', updateErr);
            });

        const { keyScope, scopes } = scopesForKeyScope(rawScope);
        return {
            isValid: true,
            userId,
            authMethod: 'api_key',
            keyScope,
            scopes,
        };
    }

    // Path B: Supabase OAuth 2.1 / Session JWT
    try {
        const { data, error } = await adminClient.auth.getUser(token);
        if (error || !data?.user?.id) {
            return { isValid: false, error: 'Invalid or expired access token' };
        }

        return {
            isValid: true,
            userId: data.user.id,
            authMethod: 'oauth',
            scopes: extractOAuthScopes(token),
        };
    } catch {
        return { isValid: false, error: 'Invalid or expired access token' };
    }
}
