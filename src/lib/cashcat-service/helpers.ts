import { getAdminClient } from '@/lib/auth-api';
import { createHash } from 'crypto';

export const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const MONTH_REGEX = /^\d{4}-\d{2}$/;
export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class ServiceError extends Error {
    status: number;
    code: string;
    details?: unknown;

    constructor(status: number, code: string, message: string, details?: unknown) {
        super(message);
        this.name = 'ServiceError';
        this.status = status;
        this.code = code;
        this.details = details;
    }
}

export function roundCurrency(value: number): number {
    return Math.round(value * 100) / 100;
}

export function getCurrentMonth(): string {
    const now = new Date();
    return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function getTodayDate(): string {
    return new Date().toISOString().slice(0, 10);
}

export function getMonthBounds(month: string): { startDate: string; endDate: string } {
    if (!MONTH_REGEX.test(month)) {
        throw new ServiceError(400, 'invalid_parameter', `Invalid month '${month}'. Use YYYY-MM.`);
    }
    const [yearStr, monthStr] = month.split('-');
    const year = Number(yearStr);
    const monthNumber = Number(monthStr);
    const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
    const startDate = `${yearStr}-${monthStr}-01`;
    const endDate = `${yearStr}-${monthStr}-${String(lastDay).padStart(2, '0')}`;
    return { startDate, endDate };
}

export function assertValidDate(date: string, fieldName = 'date'): string {
    if (!DATE_REGEX.test(date)) {
        throw new ServiceError(400, 'invalid_parameter', `Invalid ${fieldName} '${date}'. Use YYYY-MM-DD.`);
    }
    return date;
}

export function assertValidMonth(month: string, fieldName = 'month'): string {
    if (!MONTH_REGEX.test(month)) {
        throw new ServiceError(400, 'invalid_parameter', `Invalid ${fieldName} '${month}'. Use YYYY-MM.`);
    }
    return month;
}

export function idempotencyUuid(userId: string, endpoint: string, key: string): string {
    const hash = createHash('sha256')
        .update(`${userId}:${endpoint}:${key}`)
        .digest('hex');
    const hex = hash.slice(0, 32).split('');
    hex[12] = '4';
    const variantNibble = parseInt(hex[16], 16);
    hex[16] = ((variantNibble & 0x3) | 0x8).toString(16);
    const normalized = hex.join('');
    return `${normalized.slice(0, 8)}-${normalized.slice(8, 12)}-${normalized.slice(12, 16)}-${normalized.slice(16, 20)}-${normalized.slice(20, 32)}`;
}

export function calculateRolloverForCategory(
    categoryId: string,
    targetMonth: string,
    allAssignments: Array<{ category_id: string; month: string; assigned: number | null }>,
    allPayments: Array<{ category_id: string | null; date: string; amount: number; type: string }>
): number {
    if (!categoryId) return 0;

    const categoryAssignments = allAssignments.filter((a) => a.category_id === categoryId);
    const earliestAssignmentMonth = categoryAssignments.length > 0
        ? categoryAssignments.reduce(
            (earliest, a) => (a.month < earliest ? a.month : earliest),
            categoryAssignments[0].month
        )
        : null;

    if (!earliestAssignmentMonth || earliestAssignmentMonth >= targetMonth) return 0;

    const [startYear, startMonth] = earliestAssignmentMonth.split('-').map(Number);
    let year = startYear;
    let month = startMonth;
    let rollover = 0;

    while (true) {
        const monthStr = `${year}-${String(month).padStart(2, '0')}`;
        if (monthStr >= targetMonth) break;

        const assignment = allAssignments.find((a) => a.category_id === categoryId && a.month === monthStr);
        const assigned = Number(assignment?.assigned || 0);

        const { startDate, endDate } = getMonthBounds(monthStr);
        const monthSpent = allPayments
            .filter(
                (t) =>
                    t.category_id === categoryId &&
                    t.type === 'payment' &&
                    t.date >= startDate &&
                    t.date <= endDate
            )
            .reduce((sum, t) => sum + Math.abs(Number(t.amount || 0)), 0);

        rollover = rollover + assigned - monthSpent;

        month += 1;
        if (month > 12) {
            month = 1;
            year += 1;
        }
    }

    return roundCurrency(rollover);
}

export async function fetchAllPaymentsUpToDate(
    userId: string,
    endDate: string
): Promise<Array<{ category_id: string | null; date: string; amount: number; type: string }>> {
    const supabase = getAdminClient();
    const batchSize = 1000;
    let from = 0;
    let hasMore = true;
    const allRows: Array<{ category_id: string | null; date: string; amount: number; type: string }> = [];

    while (hasMore) {
        const { data, error } = await supabase
            .from('transactions')
            .select('category_id, date, amount, type, created_at')
            .eq('user_id', userId)
            .eq('type', 'payment')
            .lte('date', endDate)
            .order('date', { ascending: false })
            .order('created_at', { ascending: false })
            .range(from, from + batchSize - 1);

        if (error) {
            throw new ServiceError(500, 'query_failed', 'Failed to fetch payments', error.message);
        }

        const batch = (data || []).map((row: any) => ({
            category_id: row.category_id,
            date: row.date,
            amount: Number(row.amount || 0),
            type: row.type,
        }));

        allRows.push(...batch);
        hasMore = batch.length === batchSize;
        from += batchSize;
    }

    return allRows;
}

export function matchByName<T extends { id: string; name: string }>(
    rows: T[],
    name: string,
    entityLabel: string
): T {
    const needle = name.trim().toLowerCase();
    if (!needle) {
        throw new ServiceError(400, 'validation_failed', `${entityLabel} name cannot be empty.`);
    }

    const exact = rows.filter((r) => r.name.trim().toLowerCase() === needle);
    if (exact.length === 1) return exact[0];
    if (exact.length > 1) {
        throw new ServiceError(
            400,
            'ambiguous_name',
            `Multiple ${entityLabel}s matched '${name}'. Please pass the exact UUID.`,
            { matches: exact.map((m) => ({ id: m.id, name: m.name })) }
        );
    }

    const partial = rows.filter((r) => r.name.trim().toLowerCase().includes(needle));
    if (partial.length === 1) return partial[0];
    if (partial.length > 1) {
        throw new ServiceError(
            400,
            'ambiguous_name',
            `Multiple ${entityLabel}s partially matched '${name}'. Please be more specific or pass the UUID.`,
            { matches: partial.map((m) => ({ id: m.id, name: m.name })) }
        );
    }

    throw new ServiceError(
        404,
        'not_found',
        `${entityLabel} '${name}' not found.`,
        { available: rows.map((r) => ({ id: r.id, name: r.name })) }
    );
}

export async function resolveAccount(
    userId: string,
    opts: { account_id?: string | null; account_name?: string | null; fallbackToDefault?: boolean }
): Promise<{ id: string; name: string; type: string }> {
    const supabase = getAdminClient();
    const { data, error } = await supabase
        .from('accounts')
        .select('id, name, type, is_default, is_active')
        .eq('user_id', userId)
        .order('name');

    if (error) {
        throw new ServiceError(500, 'query_failed', 'Failed to fetch accounts', error.message);
    }

    const accounts = (data || []) as Array<{
        id: string;
        name: string;
        type: string;
        is_default: boolean;
        is_active: boolean | null;
    }>;

    if (opts.account_id) {
        const found = accounts.find((a) => a.id === opts.account_id);
        if (!found) {
            throw new ServiceError(400, 'validation_failed', `account_id '${opts.account_id}' does not belong to this user.`);
        }
        return found;
    }

    if (opts.account_name) {
        return matchByName(accounts, opts.account_name, 'account');
    }

    if (opts.fallbackToDefault) {
        const defaultAccount = accounts.find((a) => a.is_default && a.is_active !== false)
            || accounts.find((a) => a.is_default)
            || accounts.find((a) => a.is_active !== false)
            || accounts[0];

        if (!defaultAccount) {
            throw new ServiceError(400, 'validation_failed', 'No account found. Please create an account first.');
        }
        return defaultAccount;
    }

    throw new ServiceError(400, 'validation_failed', 'Provide either account_id or account_name.');
}

export async function resolveCategory(
    userId: string,
    opts: { category_id?: string | null; category_name?: string | null }
): Promise<{ id: string; name: string; group: string }> {
    const supabase = getAdminClient();
    const { data, error } = await supabase
        .from('categories')
        .select('id, name, group')
        .eq('user_id', userId)
        .order('name');

    if (error) {
        throw new ServiceError(500, 'query_failed', 'Failed to fetch categories', error.message);
    }

    const categories = (data || []) as Array<{ id: string; name: string; group: string }>;

    if (opts.category_id) {
        const found = categories.find((c) => c.id === opts.category_id);
        if (!found) {
            throw new ServiceError(400, 'validation_failed', `category_id '${opts.category_id}' does not belong to this user.`);
        }
        return found;
    }

    if (opts.category_name) {
        return matchByName(categories, opts.category_name, 'category');
    }

    throw new ServiceError(400, 'validation_failed', 'Provide either category_id or category_name.');
}

export async function resolveGroup(
    userId: string,
    opts: { group_id?: string | null; group_name?: string | null }
): Promise<{ id: string; name: string }> {
    const supabase = getAdminClient();
    const { data, error } = await supabase
        .from('groups')
        .select('id, name')
        .eq('user_id', userId)
        .order('name');

    if (error) {
        throw new ServiceError(500, 'query_failed', 'Failed to fetch groups', error.message);
    }

    const groups = (data || []) as Array<{ id: string; name: string }>;

    if (opts.group_id) {
        const found = groups.find((g) => g.id === opts.group_id);
        if (!found) {
            throw new ServiceError(400, 'validation_failed', `group_id '${opts.group_id}' does not belong to this user.`);
        }
        return found;
    }

    if (opts.group_name) {
        return matchByName(groups, opts.group_name, 'group');
    }

    throw new ServiceError(400, 'validation_failed', 'Provide either group_id or group_name.');
}
