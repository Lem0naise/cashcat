import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, any>;

const tables = vi.hoisted(() => ({
    categories: [] as Row[],
    groups: [] as Row[],
    assignments: [] as Row[],
    transactions: [] as Row[],
    import_mappings: [] as Row[],
    recurring_transactions: [] as Row[],
}));

class FakeQuery {
    private tableName: string;
    private op: 'select' | 'update' | 'delete' | 'insert' = 'select';
    private payload: Row = {};
    private filters: Array<(row: Row) => boolean> = [];
    private orderBy: Array<{ column: string; ascending: boolean }> = [];
    private rangeArgs: [number, number] | null = null;
    private limitCount: number | null = null;
    private singleMode: 'none' | 'single' | 'maybeSingle' = 'none';
    private headMode = false;

    constructor(tableName: string) {
        this.tableName = tableName;
    }

    private rows() {
        return tables[this.tableName as keyof typeof tables];
    }

    select(_columns?: string, opts?: { count?: string; head?: boolean }) {
        this.headMode = opts?.head === true;
        return this;
    }

    eq(column: string, value: unknown) {
        this.filters.push((row) => row[column] === value);
        return this;
    }

    in(column: string, values: unknown[]) {
        const normalized = values.map(String);
        this.filters.push((row) => normalized.includes(String(row[column])));
        return this;
    }

    lte(column: string, value: unknown) {
        const normalized = String(value);
        this.filters.push((row) => String(row[column]) <= normalized);
        return this;
    }

    ilike(column: string, pattern: string) {
        const needle = pattern.replace(/%/g, '').toLowerCase();
        this.filters.push((row) => String(row[column] ?? '').toLowerCase().includes(needle));
        return this;
    }

    not() {
        return this;
    }

    order(column: string, opts?: { ascending?: boolean }) {
        this.orderBy.push({ column, ascending: opts?.ascending !== false });
        return this;
    }

    range(from: number, to: number) {
        this.rangeArgs = [from, to];
        return this;
    }

    limit(count: number) {
        this.limitCount = count;
        return this;
    }

    update(payload: Row) {
        this.op = 'update';
        this.payload = payload;
        return this;
    }

    delete() {
        this.op = 'delete';
        return this;
    }

    single() {
        this.singleMode = 'single';
        return this;
    }

    maybeSingle() {
        this.singleMode = 'maybeSingle';
        return this;
    }

    private matchingRows() {
        return this.rows().filter((row) => this.filters.every((filter) => filter(row)));
    }

    private execute() {
        const rows = this.rows();
        const matched = this.matchingRows();

        if (this.op === 'update') {
            for (const row of matched) Object.assign(row, this.payload);
            if (this.singleMode !== 'none') {
                return { data: matched[0] ? { ...matched[0] } : null, error: null };
            }
            return { data: matched.map((row) => ({ ...row })), error: null };
        }

        if (this.op === 'delete') {
            for (const row of matched) rows.splice(rows.indexOf(row), 1);
            return { data: null, error: null };
        }

        if (this.headMode) {
            return { data: null, error: null, count: matched.length };
        }

        let result = [...matched];
        for (const { column, ascending } of [...this.orderBy].reverse()) {
            result.sort((a, b) => {
                const left = a[column];
                const right = b[column];
                if (left === right) return 0;
                const cmp = left < right ? -1 : 1;
                return ascending ? cmp : -cmp;
            });
        }
        if (this.rangeArgs) result = result.slice(this.rangeArgs[0], this.rangeArgs[1] + 1);
        if (this.limitCount !== null) result = result.slice(0, this.limitCount);
        result = result.map((row) => ({ ...row }));

        if (this.singleMode === 'single') {
            return { data: result[0] ?? null, error: result[0] ? null : { message: 'not found' } };
        }
        if (this.singleMode === 'maybeSingle') {
            return { data: result[0] ?? null, error: null };
        }
        return { data: result, error: null, count: matched.length };
    }

    then(resolve: (value: any) => void, reject: (reason?: any) => void) {
        return Promise.resolve(this.execute()).then(resolve, reject);
    }
}

vi.mock('@/lib/auth-api', () => ({
    getAdminClient: () => ({
        from: (table: string) => new FakeQuery(table),
    }),
}));

const {
    deleteCategory,
    getBudgetLeft,
    listCategories,
    listGroups,
    suggestCategoryForVendor,
    updateCategory,
} = await import('@/lib/cashcat-service/categories');
const { updateTransaction } = await import('@/lib/cashcat-service/transactions');

const USER_ID = 'user-1';
const ACTIVE_ID = 'cat-active';
const ARCHIVED_ID = 'cat-archived';
const UNUSED_ID = 'cat-unused';

beforeEach(() => {
    tables.groups = [
        { id: 'g1', user_id: USER_ID, name: 'Everyday' },
    ];
    tables.categories = [
        {
            id: ACTIVE_ID,
            user_id: USER_ID,
            name: 'Groceries',
            group: 'g1',
            goal: 300,
            goal_type: 'spending',
            rollover_enabled: true,
            timeframe: { type: 'monthly' },
            created_at: '2026-01-01T00:00:00Z',
            is_archived: false,
            archived_at: null,
        },
        {
            id: ARCHIVED_ID,
            user_id: USER_ID,
            name: 'Belfast Trip',
            group: 'g1',
            goal: null,
            goal_type: 'spending',
            rollover_enabled: true,
            timeframe: { type: 'monthly' },
            created_at: '2026-01-01T00:00:00Z',
            is_archived: true,
            archived_at: '2026-03-15T12:00:00Z',
        },
        {
            id: UNUSED_ID,
            user_id: USER_ID,
            name: 'Unused',
            group: 'g1',
            goal: null,
            goal_type: 'spending',
            rollover_enabled: true,
            timeframe: { type: 'monthly' },
            created_at: '2026-01-01T00:00:00Z',
            is_archived: false,
            archived_at: null,
        },
    ];
    tables.assignments = [
        { id: 'a1', user_id: USER_ID, category_id: ACTIVE_ID, month: '2026-02', assigned: 100 },
        { id: 'a2', user_id: USER_ID, category_id: ARCHIVED_ID, month: '2026-01', assigned: 100 },
        { id: 'a3', user_id: USER_ID, category_id: ARCHIVED_ID, month: '2026-02', assigned: 200 },
        { id: 'a4', user_id: USER_ID, category_id: ARCHIVED_ID, month: '2026-03', assigned: 50 },
        { id: 'a5', user_id: USER_ID, category_id: ARCHIVED_ID, month: '2026-04', assigned: 300 },
        { id: 'a6', user_id: USER_ID, category_id: UNUSED_ID, month: '2026-01', assigned: 10 },
    ];
    tables.transactions = [
        { id: 't1', user_id: USER_ID, category_id: ACTIVE_ID, date: '2026-02-10', amount: -40, type: 'payment' },
        { id: 't2', user_id: USER_ID, category_id: ARCHIVED_ID, date: '2026-01-10', amount: -50, type: 'payment', vendor: 'Belfast Hotel' },
        { id: 't3', user_id: USER_ID, category_id: ARCHIVED_ID, date: '2026-02-14', amount: -100, type: 'payment', vendor: 'Belfast Hotel' },
        { id: 't4', user_id: USER_ID, category_id: ARCHIVED_ID, date: '2026-03-20', amount: -25, type: 'payment', vendor: 'Belfast Hotel' },
        { id: 't5', user_id: USER_ID, category_id: ARCHIVED_ID, date: '2026-04-02', amount: -30, type: 'payment', vendor: 'Belfast Hotel' },
    ];
    tables.import_mappings = [
        { id: 'm1', user_id: USER_ID, match_type: 'vendor', match_value: 'Belfast Hotel', match_normalized: 'belfast hotel', category_id: ARCHIVED_ID },
    ];
});

describe('archived category service behavior', () => {
    it('hides archived categories from lists and budget rows by default', async () => {
        const active = await listCategories(USER_ID);
        expect(active.map((row: any) => row.id)).toEqual([ACTIVE_ID, UNUSED_ID]);

        const all = await listCategories(USER_ID, { include_archived: true });
        expect(all.map((row: any) => row.id)).toEqual([ARCHIVED_ID, ACTIVE_ID, UNUSED_ID]);

        const activeBudget = await getBudgetLeft(USER_ID, { month: '2026-05' });
        expect(activeBudget.map((row) => row.category_id)).toEqual([ACTIVE_ID, UNUSED_ID]);
        expect(activeBudget.find((row) => row.category_id === ACTIVE_ID)?.rollover).toBe(60);

        const allBudget = await getBudgetLeft(USER_ID, { month: '2026-05', include_archived: true });
        const archivedRow = allBudget.find((row) => row.category_id === ARCHIVED_ID);
        expect(archivedRow?.is_archived).toBe(true);
        expect(archivedRow?.rollover).toBe(175);
    });

    it('excludes archived categories from group counts and totals by default', async () => {
        const activeGroups = await listGroups(USER_ID, {
            include_category_count: true,
            include_budget_totals: true,
            month: '2026-05',
        }) as any[];
        expect(activeGroups[0].category_count).toBe(2);
        expect(activeGroups[0].month_budget_left).toBe(70);

        const allGroups = await listGroups(USER_ID, {
            include_category_count: true,
            include_budget_totals: true,
            month: '2026-05',
            include_archived: true,
        }) as any[];
        expect(allGroups[0].category_count).toBe(3);
        expect(allGroups[0].month_budget_left).toBe(245);
    });

    it('archives and restores by updating is_archived only', async () => {
        const archived = await updateCategory(USER_ID, { category_id: ACTIVE_ID, archived: true });
        expect(archived.updated).toBe(true);
        expect(tables.categories.find((row) => row.id === ACTIVE_ID)?.is_archived).toBe(true);

        const restored = await updateCategory(USER_ID, { category_id: ACTIVE_ID, archived: false });
        expect(restored.updated).toBe(true);
        expect(tables.categories.find((row) => row.id === ACTIVE_ID)?.is_archived).toBe(false);
    });

    it('allows editing a historic archived transaction while preserving its category', async () => {
        const edited = await updateTransaction(USER_ID, {
            id: 't4',
            category_id: ARCHIVED_ID,
            description: 'Corrected hotel note',
        });
        expect(edited.updated).toBe(true);

        await expect(updateTransaction(USER_ID, {
            id: 't1',
            category_id: ARCHIVED_ID,
        })).rejects.toMatchObject({ code: 'category_archived' });

        await expect(updateTransaction(USER_ID, {
            id: 't4',
            category_id: ARCHIVED_ID,
            date: '2026-04-05',
        })).rejects.toMatchObject({ code: 'validation_failed' });
    });

    it('blocks deleting a category with history unless archive_if_in_use is set', async () => {
        await expect(deleteCategory(USER_ID, { category_id: ARCHIVED_ID })).rejects.toMatchObject({
            status: 409,
            code: 'category_in_use',
        });

        const preview = await deleteCategory(USER_ID, {
            category_id: ARCHIVED_ID,
            archive_if_in_use: true,
            dry_run: true,
        }) as any;
        expect(preview).toMatchObject({ action: 'archive', transaction_count: 4 });

        const result = await deleteCategory(USER_ID, {
            category_id: ARCHIVED_ID,
            archive_if_in_use: true,
        }) as any;
        expect(result).toMatchObject({ archived: true, deleted: false });
        expect(tables.categories.find((row) => row.id === ARCHIVED_ID)?.is_archived).toBe(true);
    });

    it('still deletes genuinely unused categories', async () => {
        const result = await deleteCategory(USER_ID, { category_id: UNUSED_ID }) as any;
        expect(result).toMatchObject({ deleted: true, archived: false });
        expect(tables.categories.some((row) => row.id === UNUSED_ID)).toBe(false);
        expect(tables.assignments.some((row) => row.category_id === UNUSED_ID)).toBe(false);
    });

    it('never suggests archived categories from mappings or history', async () => {
        const suggestion = await suggestCategoryForVendor(USER_ID, { vendor: 'Belfast Hotel' });
        expect(suggestion.available_categories.map((row) => row.id)).toEqual([ACTIVE_ID, UNUSED_ID]);
        expect(suggestion.suggestions.some((row) => row.category_id === ARCHIVED_ID)).toBe(false);
        expect(suggestion.best_match?.category_id).not.toBe(ARCHIVED_ID);
    });
});
