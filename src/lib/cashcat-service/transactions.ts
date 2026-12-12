import { getAdminClient } from '@/lib/auth-api';
import { randomUUID } from 'crypto';
import {
    detectDuplicates,
    detectInternalDuplicates,
    type ExistingTransaction,
} from '@/app/utils/duplicate-detection';
import type { MappedTransaction } from '@/app/utils/import-formats';
import { suggestCategoryForVendor } from './categories';
import {
    assertValidDate,
    assertValidMonth,
    getMonthBounds,
    getTodayDate,
    idempotencyUuid,
    resolveAccount,
    resolveCategory,
    roundCurrency,
    ServiceError,
} from './helpers';

export type TransactionSource = 'manual' | 'csv' | 'api' | 'mcp' | 'recurring' | 'shortcut';

/**
 * Parse currency-formatted amount strings (e.g. "£12.50", "-$4.99", "GBP 19.00") into a finite number.
 */
export function parseFlexibleAmount(raw: unknown): number | null {
    if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
    if (typeof raw !== 'string') return null;
    const cleaned = raw
        .trim()
        .replace(/^(GBP|USD|EUR|CAD|AUD)\s*/i, '')
        .replace(/[£$€,\s]/g, '');
    if (!cleaned) return null;
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : null;
}

/**
 * Normalize a flexible date value (YYYY-MM-DD or ISO timestamp) into YYYY-MM-DD,
 * defaulting to today if omitted.
 */
export function normalizeFlexibleDate(raw?: unknown): string {
    if (raw === undefined || raw === null || raw === '') return getTodayDate();
    if (typeof raw !== 'string') return getTodayDate();
    const trimmed = raw.trim();
    const ymdMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
    if (ymdMatch) return assertValidDate(ymdMatch[1], 'date');
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
        return parsed.toISOString().slice(0, 10);
    }
    throw new ServiceError(400, 'invalid_parameter', `Invalid date '${trimmed}'. Use YYYY-MM-DD or ISO timestamp.`);
}

export interface ParsedBankNotification {
    amount: number;
    vendor: string;
    type: 'payment' | 'income';
    description: string;
}

/**
 * Deterministic parser for UK/EU/US mobile bank push notifications
 * (Monzo, Starling, Chase, Revolut, HSBC, Barclays, Amex) used by Android MacroDroid / Tasker.
 */
export function parseBankNotification(notificationText: string, notificationTitle?: string | null): ParsedBankNotification | null {
    const text = (notificationText || '').trim();
    const title = (notificationTitle || '').trim();
    const combined = [title, text].filter(Boolean).join(' — ');
    if (!text && !title) return null;

    // Match currency amount: £12.50, $4.99, €25.00, GBP 12.50
    const amountRegex = /(?:£|\$|€|GBP\s*|USD\s*|EUR\s*)(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/i;
    const amountMatch = text.match(amountRegex) || title.match(amountRegex);
    if (!amountMatch) return null;

    const amount = Number(amountMatch[1].replace(/,/g, ''));
    if (!Number.isFinite(amount) || amount <= 0) return null;

    const lower = `${title} ${text}`.toLowerCase();
    const isIncome =
        /\b(received|paid you|sent you|refund from|refunded|incoming|deposit|credited|salary)\b/i.test(lower);
    const type: 'payment' | 'income' = isIncome ? 'income' : 'payment';

    // Extract vendor from common UK/US bank notification formats:
    // - "You spent £12.50 at Tesco Express"
    // - "You paid £8.90 to Pret A Manger"
    // - "Card payment of £19.99 at Amazon UK"
    // - "£45.00 from Alex Smith"
    // - Title: "Tesco Express", Text: "£12.50"
    let vendor = '';
    const atToFromMatch =
        text.match(/\b(?:at|to|from)\s+([^.!?\n•|]+?)(?:\s+(?:using|with|on|via|for)\b|[.!?\n•|]|$)/i);
    if (atToFromMatch && atToFromMatch[1].trim().length >= 2) {
        vendor = atToFromMatch[1].trim();
    } else if (
        title &&
        !/^(monzo|starling|starling bank|chase|revolut|barclays|hsbc|natwest|lloyds|santander|amex|transaction|payment|alert)$/i.test(title) &&
        !amountRegex.test(title)
    ) {
        vendor = title;
    } else {
        // Fallback: strip the amount and boilerplate words
        vendor = text
            .replace(amountRegex, '')
            .replace(/\b(you|spent|paid|received|card payment|payment|of|at|to|from|on|your|account)\b/gi, ' ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    vendor = vendor.replace(/^[-–—:,\s]+|[-–—:,\s]+$/g, '').slice(0, 120) || 'Bank Notification';

    return {
        amount: roundCurrency(amount),
        vendor,
        type,
        description: combined.slice(0, 300),
    };
}

export interface ListTransactionsOptions {
    month?: string;
    start_date?: string;
    end_date?: string;
    category_id?: string;
    category_name?: string;
    account_id?: string;
    account_name?: string;
    vendor?: string;
    description_contains?: string;
    type?: 'income' | 'payment' | 'starting';
    source?: TransactionSource;
    needs_review?: boolean;
    amount_min?: number;
    amount_max?: number;
    sort?: 'date' | 'created_at' | 'amount' | 'vendor' | 'type';
    order?: 'asc' | 'desc';
    limit?: number;
    offset?: number;
}

export async function listTransactions(userId: string, opts: ListTransactionsOptions = {}) {
    const supabase = getAdminClient();

    let startDate = opts.start_date ? assertValidDate(opts.start_date, 'start_date') : undefined;
    let endDate = opts.end_date ? assertValidDate(opts.end_date, 'end_date') : undefined;
    if (opts.month) {
        if (startDate || endDate) {
            throw new ServiceError(400, 'invalid_parameter', 'Use either month or start_date/end_date, not both.');
        }
        const bounds = getMonthBounds(assertValidMonth(opts.month));
        startDate = bounds.startDate;
        endDate = bounds.endDate;
    }

    let categoryId = opts.category_id;
    if (!categoryId && opts.category_name) {
        const cat = await resolveCategory(userId, { category_name: opts.category_name });
        categoryId = cat.id;
    }

    let accountId = opts.account_id;
    if (!accountId && opts.account_name) {
        const acc = await resolveAccount(userId, { account_name: opts.account_name });
        accountId = acc.id;
    }

    const limit = Math.min(1000, Math.max(1, opts.limit ?? 100));
    const offset = Math.max(0, opts.offset ?? 0);
    const sortField = opts.sort || 'date';
    const ascending = (opts.order || 'desc') === 'asc';

    let query = supabase
        .from('transactions')
        .select(
            '*, account:accounts(id,name,type), category:categories(id,name,group)',
            { count: 'exact' }
        )
        .eq('user_id', userId);

    if (startDate) query = query.gte('date', startDate);
    if (endDate) query = query.lte('date', endDate);
    if (categoryId) query = query.eq('category_id', categoryId);
    if (accountId) query = query.eq('account_id', accountId);
    if (opts.type) query = query.eq('type', opts.type);
    if (opts.vendor) query = query.ilike('vendor', `%${opts.vendor}%`);
    if (opts.description_contains) query = query.ilike('description', `%${opts.description_contains}%`);
    if (opts.amount_min !== undefined) query = query.gte('amount', opts.amount_min);
    if (opts.amount_max !== undefined) query = query.lte('amount', opts.amount_max);
    if (opts.source) query = query.eq('source', opts.source);
    if (opts.needs_review !== undefined) query = query.eq('needs_review', opts.needs_review);

    const { data, error, count } = await query
        .order(sortField, { ascending, nullsFirst: true })
        .range(offset, offset + limit - 1);

    if (error) {
        throw new ServiceError(500, 'query_failed', 'Failed to fetch transactions', error.message);
    }

    return {
        transactions: (data || []) as Record<string, any>[],
        total: count || 0,
        limit,
        offset,
    };
}

function normalizeAmountSign(amount: number, type: 'income' | 'payment' | 'starting'): number {
    const rounded = roundCurrency(amount);
    if (type === 'payment') {
        return -Math.abs(rounded);
    }
    if (type === 'income') {
        return Math.abs(rounded);
    }
    return rounded;
}

async function fetchNearbyExistingTransactions(
    userId: string,
    minDate: string,
    maxDate: string
): Promise<ExistingTransaction[]> {
    const supabase = getAdminClient();
    const minObj = new Date(`${minDate}T00:00:00Z`);
    minObj.setUTCDate(minObj.getUTCDate() - 2);
    const maxObj = new Date(`${maxDate}T00:00:00Z`);
    maxObj.setUTCDate(maxObj.getUTCDate() + 2);

    const { data } = await supabase
        .from('transactions')
        .select('id, date, amount, vendor, description, account_id')
        .eq('user_id', userId)
        .gte('date', minObj.toISOString().slice(0, 10))
        .lte('date', maxObj.toISOString().slice(0, 10))
        .limit(1000);

    return ((data || []) as any[]).map((row) => ({
        id: row.id,
        date: row.date,
        amount: Number(row.amount || 0),
        vendor: row.vendor || '',
        description: row.description || null,
        account_id: row.account_id || null,
    }));
}

async function insertTransactionRowsWithFallback(
    rows: Array<Record<string, unknown>>
): Promise<{ data: any[]; error: any }> {
    const supabase = getAdminClient();
    const res = await (supabase.from('transactions') as any).insert(rows).select('*');
    if (
        res.error &&
        res.error.message &&
        (res.error.message.includes('source') ||
            res.error.message.includes('needs_review') ||
            res.error.message.includes('split_group_id') ||
            res.error.message.includes('recurring_id'))
    ) {
        const stripped = rows.map((row) => {
            const copy = { ...row };
            delete copy.source;
            delete copy.needs_review;
            delete copy.split_group_id;
            delete copy.recurring_id;
            return copy;
        });
        return (supabase.from('transactions') as any).insert(stripped).select('*');
    }
    return res;
}

export interface SplitLegInput {
    amount: number;
    category_id?: string | null;
    category_name?: string | null;
    description?: string | null;
}

export interface CreateTransactionInput {
    amount?: number;
    date?: string;
    vendor?: string | null;
    description?: string | null;
    type?: 'income' | 'payment' | 'starting';
    category_id?: string | null;
    category_name?: string | null;
    account_id?: string | null;
    account_name?: string | null;
    vendor_id?: string | null;
    source?: TransactionSource;
    needs_review?: boolean;
    idempotency_key?: string;
    dry_run?: boolean;
    skip_if_duplicate?: boolean;
    allow_uncategorized?: boolean;
    splits?: SplitLegInput[];
}

export async function createTransaction(userId: string, input: CreateTransactionInput) {
    const date = normalizeFlexibleDate(input.date);
    const type = input.type || 'payment';
    if (!['income', 'payment', 'starting'].includes(type)) {
        throw new ServiceError(400, 'validation_failed', "type must be 'payment', 'income', or 'starting'.");
    }

    const account = await resolveAccount(userId, {
        account_id: input.account_id,
        account_name: input.account_name,
        fallbackToDefault: true,
    });

    const vendor = (input.vendor || input.description || 'Transaction').trim();
    const source: TransactionSource = input.source || 'mcp';
    const supabase = getAdminClient();

    // ── Split Transaction Path ───────────────────────────────────────────────
    if (Array.isArray(input.splits) && input.splits.length > 0) {
        if (input.splits.length < 2) {
            throw new ServiceError(400, 'validation_failed', 'splits must include at least 2 legs (or omit splits for a single transaction).');
        }
        if (input.splits.length > 30) {
            throw new ServiceError(400, 'validation_failed', 'Maximum 30 split legs per transaction.');
        }

        const resolvedLegs: Array<{
            amount: number;
            category: { id: string; name: string } | null;
            description: string | null;
        }> = [];

        let absSum = 0;
        for (let i = 0; i < input.splits.length; i++) {
            const leg = input.splits[i];
            if (!Number.isFinite(leg.amount) || leg.amount === 0) {
                throw new ServiceError(400, 'validation_failed', `splits[${i}].amount must be a non-zero finite number.`);
            }
            const legAmount = normalizeAmountSign(leg.amount, type);
            absSum = roundCurrency(absSum + Math.abs(legAmount));

            let legCat: { id: string; name: string } | null = null;
            if (leg.category_id || leg.category_name) {
                legCat = await resolveCategory(userId, {
                    category_id: leg.category_id,
                    category_name: leg.category_name,
                });
            } else if (type === 'payment' && !input.allow_uncategorized) {
                const suggestion = await suggestCategoryForVendor(userId, {
                    vendor,
                    description: leg.description || input.description || undefined,
                });
                if (suggestion.best_match) {
                    legCat = { id: suggestion.best_match.category_id, name: suggestion.best_match.category_name };
                } else {
                    throw new ServiceError(
                        400,
                        'validation_failed',
                        `splits[${i}] requires category_id or category_name.`
                    );
                }
            }

            resolvedLegs.push({
                amount: legAmount,
                category: legCat,
                description: leg.description?.trim() || input.description?.trim() || null,
            });
        }

        if (input.amount !== undefined && Number.isFinite(input.amount)) {
            const expectedAbs = roundCurrency(Math.abs(input.amount));
            if (Math.abs(expectedAbs - absSum) > 0.01) {
                throw new ServiceError(
                    400,
                    'validation_failed',
                    `Split legs sum to ${absSum.toFixed(2)}, which does not match total amount ${expectedAbs.toFixed(2)}.`
                );
            }
        }

        const splitGroupId = input.idempotency_key
            ? idempotencyUuid(userId, 'transactions:split_group', input.idempotency_key)
            : randomUUID();

        if (input.idempotency_key) {
            const { data: existingLegs } = await supabase
                .from('transactions')
                .select('*')
                .eq('user_id', userId)
                .eq('split_group_id', splitGroupId);
            if (existingLegs && existingLegs.length > 0) {
                return {
                    created: false,
                    idempotent_replay: true,
                    is_split: true,
                    split_group_id: splitGroupId,
                    total_amount: normalizeAmountSign(absSum, type),
                    transactions: existingLegs,
                };
            }
        }

        const nowIso = new Date().toISOString();
        const rows = resolvedLegs.map((leg, idx) => ({
            ...(input.idempotency_key
                ? { id: idempotencyUuid(userId, 'transactions:split_leg', `${input.idempotency_key}:${idx}`) }
                : {}),
            user_id: userId,
            account_id: account.id,
            amount: leg.amount,
            date,
            vendor,
            description: leg.description,
            vendor_id: input.vendor_id || null,
            type,
            category_id: leg.category?.id ?? null,
            split_group_id: splitGroupId,
            source,
            needs_review: input.needs_review ?? (source === 'mcp' || source === 'shortcut'),
            created_at: nowIso,
        }));

        if (input.dry_run) {
            return {
                dry_run: true,
                valid: true,
                is_split: true,
                split_group_id: splitGroupId,
                total_amount: normalizeAmountSign(absSum, type),
                resolved_account: { id: account.id, name: account.name },
                legs: resolvedLegs.map((leg, idx) => ({
                    index: idx,
                    amount: leg.amount,
                    category: leg.category,
                    description: leg.description,
                })),
            };
        }

        const { data, error } = await insertTransactionRowsWithFallback(rows);
        if (error || !data?.length) {
            throw new ServiceError(400, 'insert_failed', 'Failed to create split transaction.', error?.message);
        }

        return {
            created: true,
            is_split: true,
            split_group_id: splitGroupId,
            total_amount: normalizeAmountSign(absSum, type),
            resolved_account: { id: account.id, name: account.name },
            transactions: data,
        };
    }

    // ── Single Transaction Path ──────────────────────────────────────────────
    if (input.amount === undefined || !Number.isFinite(input.amount)) {
        throw new ServiceError(400, 'validation_failed', 'amount must be a finite number.');
    }

    const amount = normalizeAmountSign(input.amount, type);

    let resolvedCategory: { id: string; name: string } | null = null;
    if (input.category_id || input.category_name) {
        resolvedCategory = await resolveCategory(userId, {
            category_id: input.category_id,
            category_name: input.category_name,
        });
    } else if (type === 'payment') {
        const suggestion = await suggestCategoryForVendor(userId, {
            vendor,
            description: input.description || undefined,
        });
        if (suggestion.best_match) {
            resolvedCategory = {
                id: suggestion.best_match.category_id,
                name: suggestion.best_match.category_name,
            };
        } else if (!input.allow_uncategorized) {
            throw new ServiceError(
                400,
                'validation_failed',
                'category_id or category_name is required for payment transactions (no auto-category match found).',
                { available_categories: suggestion.available_categories }
            );
        }
    }

    const insertId = input.idempotency_key
        ? idempotencyUuid(userId, 'transactions:post', input.idempotency_key)
        : undefined;

    if (insertId) {
        const { data: existing } = await supabase
            .from('transactions')
            .select('*')
            .eq('id', insertId)
            .eq('user_id', userId)
            .maybeSingle();
        if (existing) {
            return {
                created: false,
                idempotent_replay: true,
                transaction: existing,
            };
        }
    }

    // Check nearby transactions for likely duplicate
    const existingNearby = await fetchNearbyExistingTransactions(userId, date, date);
    const candidate: MappedTransaction = {
        rowIndex: 0,
        date,
        vendor,
        amount,
        description: input.description || '',
        categoryName: resolvedCategory?.name || '',
        categoryGroupName: '',
        accountName: account.name,
        isStartingBalance: type === 'starting',
        rawRow: [],
    };
    const [dupCheck] = detectDuplicates([candidate], existingNearby, { accountId: account.id });
    const duplicateWarning = dupCheck?.isDuplicate
        ? {
            confidence: roundCurrency(dupCheck.confidence),
            reason: dupCheck.reason,
            matched_transaction: dupCheck.matchedTransaction,
        }
        : null;

    const insertPayload: Record<string, unknown> = {
        ...(insertId ? { id: insertId } : {}),
        user_id: userId,
        account_id: account.id,
        amount,
        date,
        vendor,
        description: input.description?.trim() || null,
        vendor_id: input.vendor_id || null,
        type,
        category_id: resolvedCategory?.id ?? null,
        source,
        needs_review: input.needs_review ?? (source === 'mcp' || source === 'shortcut' || resolvedCategory === null),
        created_at: new Date().toISOString(),
    };

    if (input.skip_if_duplicate && duplicateWarning) {
        return {
            created: false,
            skipped_duplicate: true,
            duplicate_warning: duplicateWarning,
            transaction: insertPayload,
        };
    }

    if (input.dry_run) {
        return {
            dry_run: true,
            valid: true,
            resolved_account: { id: account.id, name: account.name },
            resolved_category: resolvedCategory,
            duplicate_warning: duplicateWarning,
            transaction: insertPayload,
        };
    }

    const { data, error } = await insertTransactionRowsWithFallback([insertPayload]);
    if (error || !data?.[0]) {
        throw new ServiceError(400, 'insert_failed', 'Failed to create transaction.', error?.message);
    }

    return {
        created: true,
        resolved_account: { id: account.id, name: account.name },
        resolved_category: resolvedCategory,
        duplicate_warning: duplicateWarning,
        transaction: data[0],
    };
}

export interface BulkCreateTransactionItem {
    amount: number;
    date: string;
    vendor: string;
    description?: string | null;
    type?: 'income' | 'payment' | 'starting';
    category_id?: string | null;
    category_name?: string | null;
    account_id?: string | null;
    account_name?: string | null;
}

export interface BulkCreateTransactionsInput {
    transactions: BulkCreateTransactionItem[];
    default_account_id?: string | null;
    default_account_name?: string | null;
    skip_duplicates?: boolean;
    auto_categorize?: boolean;
    needs_review?: boolean;
    source?: TransactionSource;
    dry_run?: boolean;
}

export async function bulkCreateTransactions(userId: string, input: BulkCreateTransactionsInput) {
    if (!Array.isArray(input.transactions) || input.transactions.length === 0) {
        throw new ServiceError(400, 'validation_failed', 'transactions must be a non-empty array.');
    }
    if (input.transactions.length > 200) {
        throw new ServiceError(400, 'validation_failed', 'Maximum 200 transactions per bulk call.');
    }

    const defaultAccount = await resolveAccount(userId, {
        account_id: input.default_account_id,
        account_name: input.default_account_name,
        fallbackToDefault: true,
    });

    const skipDuplicates = input.skip_duplicates ?? true;
    const autoCategorize = input.auto_categorize ?? true;
    const source: TransactionSource = input.source || 'mcp';
    const needsReview = input.needs_review ?? true;

    const normalizedItems: Array<{
        index: number;
        mapped: MappedTransaction;
        type: 'income' | 'payment' | 'starting';
        accountId: string;
        accountName: string;
        categoryId: string | null;
        categoryName: string | null;
        error?: string;
    }> = [];

    const dates: string[] = [];

    for (let i = 0; i < input.transactions.length; i++) {
        const item = input.transactions[i];
        try {
            if (!Number.isFinite(item.amount)) {
                throw new Error('amount must be a finite number');
            }
            const date = assertValidDate(item.date, `transactions[${i}].date`);
            dates.push(date);
            const type = item.type || (item.amount > 0 ? 'payment' : 'payment');
            const amount = normalizeAmountSign(item.amount, type);
            const vendor = (item.vendor || item.description || 'Imported Transaction').trim();

            const acc = item.account_id || item.account_name
                ? await resolveAccount(userId, { account_id: item.account_id, account_name: item.account_name })
                : defaultAccount;

            let cat: { id: string; name: string } | null = null;
            if (item.category_id || item.category_name) {
                cat = await resolveCategory(userId, {
                    category_id: item.category_id,
                    category_name: item.category_name,
                });
            } else if (type === 'payment' && autoCategorize) {
                const suggestion = await suggestCategoryForVendor(userId, {
                    vendor,
                    description: item.description || undefined,
                });
                if (suggestion.best_match) {
                    cat = {
                        id: suggestion.best_match.category_id,
                        name: suggestion.best_match.category_name,
                    };
                }
            }

            if (type === 'payment' && !cat) {
                throw new Error(`Could not resolve category for "${vendor}". Provide category_name or category_id.`);
            }

            normalizedItems.push({
                index: i,
                mapped: {
                    rowIndex: i,
                    date,
                    vendor,
                    amount,
                    description: item.description || '',
                    categoryName: cat?.name || '',
                    categoryGroupName: '',
                    accountName: acc.name,
                    isStartingBalance: type === 'starting',
                    rawRow: [],
                },
                type,
                accountId: acc.id,
                accountName: acc.name,
                categoryId: cat?.id ?? null,
                categoryName: cat?.name ?? null,
            });
        } catch (err) {
            normalizedItems.push({
                index: i,
                mapped: {
                    rowIndex: i,
                    date: item.date || '',
                    vendor: item.vendor || '',
                    amount: Number(item.amount || 0),
                    description: item.description || '',
                    categoryName: '',
                    categoryGroupName: '',
                    accountName: defaultAccount.name,
                    isStartingBalance: false,
                    rawRow: [],
                },
                type: item.type || 'payment',
                accountId: defaultAccount.id,
                accountName: defaultAccount.name,
                categoryId: null,
                categoryName: null,
                error: err instanceof Error ? err.message : 'Invalid transaction item',
            });
        }
    }

    const validItems = normalizedItems.filter((n) => !n.error);
    const errors = normalizedItems
        .filter((n) => n.error)
        .map((n) => ({ index: n.index, vendor: n.mapped.vendor, error: n.error }));

    const sortedDates = dates.slice().sort();
    const existingNearby = sortedDates.length > 0
        ? await fetchNearbyExistingTransactions(userId, sortedDates[0], sortedDates[sortedDates.length - 1])
        : [];

    const mappedForDup = validItems.map((v) => v.mapped);
    const dbDupResults = detectDuplicates(mappedForDup, existingNearby);
    const internalDups = detectInternalDuplicates(mappedForDup);

    const toInsert: Array<{ item: (typeof validItems)[number]; payload: Record<string, unknown> }> = [];
    const duplicates: Array<{
        index: number;
        vendor: string;
        date: string;
        amount: number;
        reason: string;
        matched_transaction_id?: string;
    }> = [];

    for (let idx = 0; idx < validItems.length; idx++) {
        const entry = validItems[idx];
        const dbDup = dbDupResults[idx];
        const isInternalDup = internalDups.has(idx);

        if (dbDup?.isDuplicate || isInternalDup) {
            duplicates.push({
                index: entry.index,
                vendor: entry.mapped.vendor,
                date: entry.mapped.date,
                amount: entry.mapped.amount,
                reason: isInternalDup
                    ? 'Duplicate within submitted batch'
                    : (dbDup.reason || 'Likely duplicate of existing transaction'),
                matched_transaction_id: dbDup?.matchedTransaction?.id,
            });
            if (skipDuplicates) continue;
        }

        toInsert.push({
            item: entry,
            payload: {
                user_id: userId,
                account_id: entry.accountId,
                amount: entry.mapped.amount,
                date: entry.mapped.date,
                vendor: entry.mapped.vendor,
                description: entry.mapped.description || null,
                type: entry.type,
                category_id: entry.categoryId,
                source,
                needs_review: needsReview,
                created_at: new Date().toISOString(),
            },
        });
    }

    if (input.dry_run) {
        return {
            dry_run: true,
            summary: {
                submitted: input.transactions.length,
                ready_to_insert: toInsert.length,
                duplicates_detected: duplicates.length,
                errors: errors.length,
            },
            preview: toInsert.map(({ item, payload }) => ({
                index: item.index,
                date: payload.date,
                vendor: payload.vendor,
                amount: payload.amount,
                type: payload.type,
                account_name: item.accountName,
                category_name: item.categoryName,
                description: payload.description,
            })),
            duplicates,
            errors,
        };
    }

    let insertedRows: any[] = [];
    if (toInsert.length > 0) {
        const { data, error } = await insertTransactionRowsWithFallback(toInsert.map((t) => t.payload));
        if (error) {
            throw new ServiceError(400, 'insert_failed', 'Failed to bulk insert transactions.', error.message);
        }
        insertedRows = data || [];
    }

    return {
        created: true,
        summary: {
            submitted: input.transactions.length,
            inserted: insertedRows.length,
            skipped_duplicates: skipDuplicates ? duplicates.length : 0,
            errors: errors.length,
        },
        transactions: insertedRows,
        duplicates,
        errors,
    };
}

export interface UpdateTransactionInput {
    id: string;
    amount?: number;
    date?: string;
    vendor?: string;
    description?: string | null;
    type?: 'income' | 'payment' | 'starting';
    category_id?: string | null;
    category_name?: string | null;
    account_id?: string | null;
    account_name?: string | null;
    needs_review?: boolean;
    dry_run?: boolean;
}

export async function updateTransaction(userId: string, input: UpdateTransactionInput) {
    if (!input.id) throw new ServiceError(400, 'validation_failed', 'Transaction id is required.');

    const supabase = getAdminClient();
    const { data: existing, error: fetchErr } = await supabase
        .from('transactions')
        .select('*')
        .eq('id', input.id)
        .eq('user_id', userId)
        .maybeSingle();

    if (fetchErr || !existing) {
        throw new ServiceError(404, 'not_found', `Transaction '${input.id}' not found.`);
    }

    const updates: Record<string, unknown> = {};
    const effectiveType = (input.type || (existing as any).type || 'payment') as 'income' | 'payment' | 'starting';

    if (input.type !== undefined) updates.type = input.type;
    if (input.amount !== undefined) {
        if (!Number.isFinite(input.amount)) {
            throw new ServiceError(400, 'validation_failed', 'amount must be a finite number.');
        }
        updates.amount = normalizeAmountSign(input.amount, effectiveType);
    }
    if (input.date !== undefined) updates.date = assertValidDate(input.date, 'date');
    if (input.vendor !== undefined) updates.vendor = input.vendor.trim();
    if (input.description !== undefined) updates.description = input.description?.trim() || null;
    if (input.needs_review !== undefined) updates.needs_review = input.needs_review;

    if (input.category_id || input.category_name) {
        const cat = await resolveCategory(userId, {
            category_id: input.category_id,
            category_name: input.category_name,
        });
        updates.category_id = cat.id;
    } else if (input.category_id === null) {
        updates.category_id = null;
    }

    if (input.account_id || input.account_name) {
        const acc = await resolveAccount(userId, {
            account_id: input.account_id,
            account_name: input.account_name,
        });
        updates.account_id = acc.id;
    }

    if (Object.keys(updates).length === 0) {
        throw new ServiceError(400, 'validation_failed', 'No update fields provided.');
    }

    if (input.dry_run) {
        return { dry_run: true, id: input.id, updates };
    }

    const { data, error } = await (supabase
        .from('transactions') as any)
        .update(updates)
        .eq('id', input.id)
        .eq('user_id', userId)
        .select('*')
        .single();

    if (error || !data) {
        throw new ServiceError(400, 'update_failed', 'Failed to update transaction.', error?.message);
    }

    return { updated: true, transaction: data };
}

export async function deleteTransaction(userId: string, input: { id: string; dry_run?: boolean }) {
    if (!input.id) throw new ServiceError(400, 'validation_failed', 'Transaction id is required.');

    const supabase = getAdminClient();
    const { data: existing, error: fetchErr } = await supabase
        .from('transactions')
        .select('*')
        .eq('id', input.id)
        .eq('user_id', userId)
        .maybeSingle();

    if (fetchErr || !existing) {
        throw new ServiceError(404, 'not_found', `Transaction '${input.id}' not found.`);
    }

    if (input.dry_run) {
        return { dry_run: true, transaction: existing };
    }

    const { error } = await supabase
        .from('transactions')
        .delete()
        .eq('id', input.id)
        .eq('user_id', userId);

    if (error) {
        throw new ServiceError(400, 'delete_failed', 'Failed to delete transaction.', error.message);
    }

    return { deleted: true, id: input.id, deleted_transaction: existing };
}

export async function markTransactionsReviewed(userId: string, input: { ids?: string[]; all?: boolean }) {
    const supabase = getAdminClient();
    if (!input.all && (!input.ids || input.ids.length === 0)) {
        throw new ServiceError(400, 'validation_failed', 'Provide either ids[] or all=true.');
    }

    let query = (supabase.from('transactions') as any)
        .update({ needs_review: false })
        .eq('user_id', userId)
        .eq('needs_review', true);

    if (!input.all && input.ids) {
        query = query.in('id', input.ids);
    }

    const { data, error } = await query.select('id');
    if (error) {
        throw new ServiceError(400, 'update_failed', 'Failed to mark transactions reviewed.', error.message);
    }

    return { updated_count: (data || []).length };
}
