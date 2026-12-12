import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { DELETE, GET, OPTIONS, POST } from '@/app/api/mcp/route';
import { GET as getProtectedResource } from '@/app/api/oauth/protected-resource/route';

describe('MCP & OAuth 2.1 HTTP routes', () => {
    it('returns HTTP 401 with RFC 9728 WWW-Authenticate challenge on unauthenticated POST /api/mcp', async () => {
        const req = new NextRequest('https://cashcat.app/api/mcp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
        });

        const res = await POST(req);
        expect(res.status).toBe(401);
        const wwwAuth = res.headers.get('www-authenticate');
        expect(wwwAuth).toContain('Bearer');
        expect(wwwAuth).toContain('resource_metadata="https://cashcat.app/.well-known/oauth-protected-resource"');
        expect(wwwAuth).toContain('scope="profile email offline_access"');
    });

    it('returns Streamable HTTP metadata on GET /api/mcp and 405 on SSE-only Accept', async () => {
        const jsonReq = new NextRequest('https://cashcat.app/api/mcp', {
            method: 'GET',
            headers: { Accept: 'application/json' },
        });
        const jsonRes = await GET(jsonReq);
        expect(jsonRes.status).toBe(200);
        const body = await jsonRes.json();
        expect(body.transport).toBe('streamable-http');
        expect(body.oauth_protected_resource).toBe('https://cashcat.app/.well-known/oauth-protected-resource');
        expect(body.tool_count).toBe(33);

        const sseReq = new NextRequest('https://cashcat.app/api/mcp', {
            method: 'GET',
            headers: { Accept: 'text/event-stream' },
        });
        const sseRes = await GET(sseReq);
        expect(sseRes.status).toBe(405);
    });

    it('handles OPTIONS preflight and DELETE session teardown cleanly', async () => {
        const optRes = await OPTIONS();
        expect(optRes.status).toBe(204);
        expect(optRes.headers.get('access-control-allow-origin')).toBe('*');

        const delRes = await DELETE();
        expect(delRes.status).toBe(204);
    });

    it('serves RFC 9728 protected resource metadata', async () => {
        const req = new NextRequest('https://cashcat.app/.well-known/oauth-protected-resource', {
            method: 'GET',
        });
        const res = await getProtectedResource(req);
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.resource).toBe('https://cashcat.app/api/mcp');
        expect(body.bearer_methods_supported).toContain('header');
        expect(body.scopes_supported).not.toContain('openid');
        expect(body.scopes_supported).toContain('profile');
        expect(body.scopes_supported).toContain('email');
        expect(body.scopes_supported).toContain('offline_access');
    });
});
