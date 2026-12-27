import { describe, expect, it } from 'vitest';
import { buildWwwAuthenticateHeader, type AuthResult } from '@/lib/auth-api';
import {
    buildPromptMessages,
    handleJsonRpcMessage,
    MCP_PROMPTS,
    MCP_RESOURCES,
    MCP_TOOLS,
} from '@/lib/mcp/server';

const READ_WRITE_AUTH: Extract<AuthResult, { isValid: true }> = {
    isValid: true,
    userId: '00000000-0000-4000-8000-000000000001',
    authMethod: 'api_key',
    keyScope: 'read_write',
    scopes: ['mcp:read', 'mcp:write'],
};

const READ_ONLY_AUTH: Extract<AuthResult, { isValid: true }> = {
    isValid: true,
    userId: '00000000-0000-4000-8000-000000000001',
    authMethod: 'api_key',
    keyScope: 'read',
    scopes: ['mcp:read'],
};

describe('CashCat MCP Server (Streamable HTTP v2)', () => {
    it('builds RFC 9728 WWW-Authenticate header', () => {
        const header = buildWwwAuthenticateHeader('https://cashcat.app/');
        expect(header).toBe(
            'Bearer resource_metadata="https://cashcat.app/.well-known/oauth-protected-resource", scope="profile email offline_access"'
        );
    });

    it('negotiates protocol version and advertises tools, resources, and prompts on initialize', async () => {
        const res = await handleJsonRpcMessage(
            {
                jsonrpc: '2.0',
                id: 1,
                method: 'initialize',
                params: { protocolVersion: '2025-03-26' },
            },
            READ_WRITE_AUTH
        );

        expect(res).not.toBeNull();
        expect(res?.error).toBeUndefined();
        const result = res?.result as any;
        expect(result.protocolVersion).toBe('2025-03-26');
        expect(result.capabilities.tools).toBeDefined();
        expect(result.capabilities.resources).toBeDefined();
        expect(result.capabilities.prompts).toBeDefined();
        expect(result.serverInfo.version).toBe('2.0.0');
    });

    it('returns null for JSON-RPC notifications (202 Accepted)', async () => {
        const res = await handleJsonRpcMessage(
            {
                jsonrpc: '2.0',
                method: 'notifications/initialized',
            },
            READ_WRITE_AUTH
        );
        expect(res).toBeNull();
    });

    it('lists all 33 read/write tools with annotations for read_write tokens', async () => {
        const res = await handleJsonRpcMessage(
            { jsonrpc: '2.0', id: 2, method: 'tools/list' },
            READ_WRITE_AUTH
        );
        const tools = (res?.result as any).tools;
        expect(tools.length).toBe(MCP_TOOLS.length);
        expect(tools.length).toBe(33);

        const deleteTx = tools.find((t: any) => t.name === 'cashcat_delete_transaction');
        expect(deleteTx.annotations.destructiveHint).toBe(true);
        expect(deleteTx.annotations.readOnlyHint).toBe(false);

        const createTx = tools.find((t: any) => t.name === 'cashcat_create_transaction');
        expect(createTx.inputSchema.properties.splits).toBeDefined();

        const recurringTool = tools.find((t: any) => t.name === 'cashcat_create_recurring');
        expect(recurringTool).toBeDefined();

        const overview = tools.find((t: any) => t.name === 'cashcat_financial_overview');
        expect(overview.annotations.readOnlyHint).toBe(true);
    });

    it('filters tools/list to read-only tools for read-scoped API keys', async () => {
        const res = await handleJsonRpcMessage(
            { jsonrpc: '2.0', id: 3, method: 'tools/list' },
            READ_ONLY_AUTH
        );
        const tools = (res?.result as any).tools;
        expect(tools.length).toBe(5);
        expect(tools.every((t: any) => t.annotations.readOnlyHint === true)).toBe(true);
    });

    it('blocks write tools with -32003 when authenticated with a read-only key', async () => {
        const res = await handleJsonRpcMessage(
            {
                jsonrpc: '2.0',
                id: 4,
                method: 'tools/call',
                params: {
                    name: 'cashcat_create_transaction',
                    arguments: { amount: 12.5, date: '2026-12-12', vendor: 'Pret' },
                },
            },
            READ_ONLY_AUTH
        );
        expect(res?.error?.code).toBe(-32003);
        expect(res?.error?.message).toContain('read-only');
    });

    it('exposes archived category options on category tools and get queries', async () => {
        const res = await handleJsonRpcMessage(
            { jsonrpc: '2.0', id: 20, method: 'tools/list' },
            READ_WRITE_AUTH
        );
        const tools = (res?.result as any).tools;
        const updateCategory = tools.find((t: any) => t.name === 'cashcat_update_category');
        const deleteCategory = tools.find((t: any) => t.name === 'cashcat_delete_category');
        const getTool = tools.find((t: any) => t.name === 'cashcat_get');

        expect(updateCategory.inputSchema.properties.archived.type).toBe('boolean');
        expect(deleteCategory.inputSchema.properties.archive_if_in_use.default).toBe(true);
        expect(getTool.inputSchema.properties.query.description).toContain('include_archived');
    });

    it('returns -32602 for unknown tool names', async () => {
        const res = await handleJsonRpcMessage(
            {
                jsonrpc: '2.0',
                id: 5,
                method: 'tools/call',
                params: { name: 'cashcat_nonexistent', arguments: {} },
            },
            READ_WRITE_AUTH
        );
        expect(res?.error?.code).toBe(-32602);
    });

    it('lists resources and prompts and builds workflow prompt messages', async () => {
        const resourcesRes = await handleJsonRpcMessage(
            { jsonrpc: '2.0', id: 6, method: 'resources/list' },
            READ_WRITE_AUTH
        );
        expect((resourcesRes?.result as any).resources).toEqual(MCP_RESOURCES);

        const promptsRes = await handleJsonRpcMessage(
            { jsonrpc: '2.0', id: 7, method: 'prompts/list' },
            READ_WRITE_AUTH
        );
        expect((promptsRes?.result as any).prompts).toEqual(MCP_PROMPTS);

        const receiptPrompt = buildPromptMessages('log-receipt', { account_name: 'Monzo' });
        expect(receiptPrompt.messages[0].content.text).toContain('Monzo');
        expect(receiptPrompt.messages[0].content.text).toContain('cashcat_suggest_category');
    });
});
