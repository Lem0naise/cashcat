import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, MCP-Protocol-Version',
};

function getOrigin(request: NextRequest): string {
    const forwardedHost = request.headers.get('x-forwarded-host');
    const forwardedProto = request.headers.get('x-forwarded-proto') || 'https';
    if (forwardedHost) {
        return `${forwardedProto}://${forwardedHost}`;
    }
    return new URL(request.url).origin;
}

export async function OPTIONS() {
    return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

/**
 * RFC 9728 OAuth 2.0 Protected Resource Metadata for CashCat MCP.
 * Rewritten from /.well-known/oauth-protected-resource and
 * /.well-known/oauth-protected-resource/api/mcp via next.config.ts.
 */
export async function GET(request: NextRequest) {
    const origin = getOrigin(request).replace(/\/$/, '');
    const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '');

    const authorizationServers = supabaseUrl
        ? [`${supabaseUrl}/auth/v1`]
        : [];

    return NextResponse.json(
        {
            resource: `${origin}/api/mcp`,
            authorization_servers: authorizationServers,
            bearer_methods_supported: ['header'],
            scopes_supported: ['openid', 'profile', 'email', 'mcp:read', 'mcp:write'],
            resource_name: 'CashCat MCP Server',
            resource_documentation: `${origin}/docs/mcp`,
        },
        {
            headers: {
                ...CORS_HEADERS,
                'Cache-Control': 'public, max-age=300',
            },
        }
    );
}
