import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const state = vi.hoisted(() => ({
    eqCalls: [] as Array<[string, unknown]>,
    selectClauses: [] as string[],
}));

vi.mock('@/lib/auth-api', () => ({
    verifyApiKey: async () => ({ isValid: true, userId: 'user-1' }),
    getAdminClient: () => ({
        from: () => {
            const query: Record<string, any> = {};
            for (const method of ['ilike', 'not', 'gt', 'lte', 'in', 'or', 'order', 'range']) {
                query[method] = () => query;
            }
            query.select = (clause: string) => {
                state.selectClauses.push(clause);
                return query;
            };
            query.eq = (column: string, value: unknown) => {
                state.eqCalls.push([column, value]);
                return query;
            };
            query.then = (resolve: (value: unknown) => void, reject: (reason?: unknown) => void) =>
                Promise.resolve({ data: [], error: null, count: 0 }).then(resolve, reject);
            return query;
        },
    }),
}));

const { GET } = await import('@/app/api/v1/categories/route');

beforeEach(() => {
    state.eqCalls = [];
    state.selectClauses = [];
});

describe('GET /api/v1/categories archive filters', () => {
    it('returns only active categories by default and exposes archive fields', async () => {
        const res = await GET(new NextRequest('https://cashcat.app/api/v1/categories'));
        expect(res.status).toBe(200);
        expect(state.eqCalls).toContainEqual(['is_archived', false]);
        expect(state.selectClauses[0]).toContain('is_archived');
        expect(state.selectClauses[0]).toContain('archived_at');
    });

    it('supports explicit is_archived and include_archived flags', async () => {
        await GET(new NextRequest('https://cashcat.app/api/v1/categories?is_archived=true'));
        expect(state.eqCalls).toContainEqual(['is_archived', true]);
        expect(state.eqCalls).not.toContainEqual(['is_archived', false]);

        state.eqCalls = [];
        await GET(new NextRequest('https://cashcat.app/api/v1/categories?include_archived=true'));
        expect(state.eqCalls.some(([column]) => column === 'is_archived')).toBe(false);
    });
});
