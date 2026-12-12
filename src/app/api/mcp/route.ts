import { buildWwwAuthenticateHeader, verifyApiKey } from '@/lib/auth-api';
import {
    DEFAULT_PROTOCOL_VERSION,
    handleJsonRpcMessage,
    MCP_SERVER_INFO,
    MCP_TOOLS,
    SUPPORTED_PROTOCOL_VERSIONS,
} from '@/lib/mcp/server';
import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CORS_HEADERS: Record<string, string> = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, Accept, MCP-Protocol-Version, Mcp-Session-Id',
    'Access-Control-Expose-Headers': 'WWW-Authenticate, MCP-Protocol-Version, Mcp-Session-Id',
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

export async function DELETE() {
    // Stateless Streamable HTTP server: session termination is a clean no-op
    return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(request: NextRequest) {
    const accept = request.headers.get('accept') || '';
    const origin = getOrigin(request).replace(/\/$/, '');

    // Per MCP Streamable HTTP spec, return 405 if client asks for a standalone SSE stream
    // on a stateless endpoint that does not initiate server-push streams.
    if (accept.includes('text/event-stream') && !accept.includes('application/json')) {
        return new NextResponse('Standalone SSE stream not supported on stateless MCP endpoint.', {
            status: 405,
            headers: {
                ...CORS_HEADERS,
                Allow: 'POST, OPTIONS, DELETE',
            },
        });
    }

    return NextResponse.json(
        {
            name: MCP_SERVER_INFO.name,
            version: MCP_SERVER_INFO.version,
            transport: 'streamable-http',
            protocol_versions: SUPPORTED_PROTOCOL_VERSIONS,
            endpoint: `${origin}/api/mcp`,
            oauth_protected_resource: `${origin}/.well-known/oauth-protected-resource`,
            documentation: `${origin}/docs/mcp`,
            tool_count: MCP_TOOLS.length,
            auth: 'OAuth 2.1 (automatic discovery via 401 challenge) or Authorization: Bearer cc_live_...',
        },
        { headers: CORS_HEADERS }
    );
}

export async function POST(request: NextRequest) {
    const origin = getOrigin(request);

    // Authenticate every Streamable HTTP POST request.
    // Returning HTTP 401 with WWW-Authenticate triggers OAuth 2.1 auto-discovery
    // in Claude.ai, Claude Mobile, ChatGPT, and MCP Inspector.
    const auth = await verifyApiKey(request);
    if (!auth.isValid) {
        return NextResponse.json(
            {
                jsonrpc: '2.0',
                id: null,
                error: {
                    code: -32001,
                    message: 'Unauthorized',
                    data: { reason: auth.error },
                },
            },
            {
                status: 401,
                headers: {
                    ...CORS_HEADERS,
                    'WWW-Authenticate': buildWwwAuthenticateHeader(origin),
                },
            }
        );
    }

    let payload: unknown;
    try {
        payload = await request.json();
    } catch {
        return NextResponse.json(
            { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } },
            { status: 400, headers: CORS_HEADERS }
        );
    }

    const protocolHeader = request.headers.get('mcp-protocol-version');
    const responseProtocolVersion =
        protocolHeader && (SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(protocolHeader)
            ? protocolHeader
            : DEFAULT_PROTOCOL_VERSION;

    const responseHeaders: Record<string, string> = {
        ...CORS_HEADERS,
        'MCP-Protocol-Version': responseProtocolVersion,
    };

    // Handle JSON-RPC batch requests
    if (Array.isArray(payload)) {
        if (payload.length === 0) {
            return NextResponse.json(
                { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request: empty batch' } },
                { status: 400, headers: responseHeaders }
            );
        }
        const results = await Promise.all(payload.map((item) => handleJsonRpcMessage(item, auth)));
        const nonNull = results.filter((r) => r !== null);
        if (nonNull.length === 0) {
            return new NextResponse(null, { status: 202, headers: responseHeaders });
        }
        return NextResponse.json(nonNull, { headers: responseHeaders });
    }

    const result = await handleJsonRpcMessage(payload, auth);
    if (result === null) {
        return new NextResponse(null, { status: 202, headers: responseHeaders });
    }

    return NextResponse.json(result, { headers: responseHeaders });
}
