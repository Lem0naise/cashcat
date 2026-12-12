import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, MCP-Protocol-Version',
};

export async function OPTIONS() {
    return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

/**
 * RFC 8414 Authorization Server Metadata proxy for MCP clients that probe
 * /.well-known/oauth-authorization-server directly on the CashCat origin.
 * Proxies Supabase Auth's native OAuth 2.1 server metadata.
 */
export async function GET() {
    const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '');
    if (!supabaseUrl) {
        return NextResponse.json(
            { error: 'server_not_configured', error_description: 'Supabase URL is not configured.' },
            { status: 500, headers: CORS_HEADERS }
        );
    }

    const upstreamUrl = `${supabaseUrl}/auth/v1/.well-known/oauth-authorization-server`;
    try {
        const res = await fetch(upstreamUrl, {
            headers: { Accept: 'application/json' },
            cache: 'no-store',
        });

        if (!res.ok) {
            return NextResponse.json(
                {
                    error: 'oauth_server_unavailable',
                    error_description:
                        'Supabase OAuth 2.1 Server metadata could not be retrieved. Ensure OAuth Server is enabled in Supabase Dashboard -> Authentication -> OAuth Server.',
                    upstream_status: res.status,
                },
                { status: 502, headers: CORS_HEADERS }
            );
        }

        const metadata = await res.json();
        return NextResponse.json(metadata, {
            headers: {
                ...CORS_HEADERS,
                'Cache-Control': 'public, max-age=300',
            },
        });
    } catch (error) {
        return NextResponse.json(
            {
                error: 'oauth_server_unreachable',
                error_description: error instanceof Error ? error.message : 'Failed to fetch authorization server metadata',
            },
            { status: 502, headers: CORS_HEADERS }
        );
    }
}
