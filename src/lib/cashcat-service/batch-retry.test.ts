import { expect, it, vi } from 'vitest';
import { bulkCreateTransactions } from './transactions';
import { getAdminClient } from '@/lib/auth-api';
import { createBatchCategorySuggester } from './categories';

vi.mock('@/lib/auth-api', () => ({ getAdminClient: vi.fn() }));
vi.mock('./helpers', async importOriginal => ({
    ...await importOriginal<typeof import('./helpers')>(),
    resolveAccount: async () => ({ id: 'a', name: 'First' }),
}));
vi.mock('./categories', () => ({
    createBatchCategorySuggester: vi.fn(async () => ({ categories: [], suggest: () => null })),
}));

it('batches lookups, keeps equal payments on different accounts and resumes after a failed chunk', async () => {
    const saved = new Map<string, { id: string }>();
    const accounts = [{ id: 'a', name: 'First' }, { id: 'b', name: 'Second' }];
    const range = vi.fn(() => ({ data: [] }));
    let fail = true;
    const from = (table: string) => ({
        data: table === 'accounts' ? accounts : [],
        select() { return this; },
        eq() { return this; },
        gte() { return this; },
        lte() { return this; },
        order() { return this; },
        range,
        in(column: string, ids: string[]) {
            return column === 'id' ? { data: ids.map(id => saved.get(id)).filter(Boolean) } : this;
        },
        insert(rows: { id: string }[]) {
            return { select() {
                if (fail && saved.size === 250) return { error: { message: 'timeout' } };
                for (const row of rows) {
                    expect(saved.has(row.id)).toBe(false);
                    saved.set(row.id, row);
                }
                return { data: rows };
            } };
        },
    });
    vi.mocked(getAdminClient).mockReturnValue({ from } as unknown as ReturnType<typeof getAdminClient>);
    const input = {
        transactions: Array.from({ length: 1000 }, (_, i) => ({
            date: '2026-01-01', amount: Math.floor(i / 2) + 1, account_id: i % 2 ? 'a' : 'b', vendor: 'Cafe',
        })),
        idempotency_key: 'statement',
    };
    const preview = await bulkCreateTransactions('owner', { ...input, dry_run: true });
    expect(preview.summary).toMatchObject({ ready_to_insert: 1000, errors: 0 });
    expect(createBatchCategorySuggester).toHaveBeenCalledTimes(1);
    expect(range).toHaveBeenCalledTimes(1);
    await expect(bulkCreateTransactions('owner', input)).rejects.toThrow('Failed to bulk insert');
    expect(saved.size).toBe(250);
    fail = false;
    const retry = await bulkCreateTransactions('owner', input);
    expect(retry.summary).toMatchObject({ inserted: 750, idempotent_replays: 250 });
    expect(saved.size).toBe(1000);
    expect(await bulkCreateTransactions('owner', input)).toMatchObject({ idempotent_replay: true });
});
