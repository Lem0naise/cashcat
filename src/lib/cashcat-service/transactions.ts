import { getAdminClient } from '@/lib/auth-api';
import { archiveCutoffMonth } from '@/lib/rollover';
import { randomUUID } from 'crypto';
import {
    detectDuplicates,
    detectInternalDuplicates,
    type ExistingTransaction,
} from '@/app/utils/duplicate-detection';
import type { MappedTransaction } from '@/app/utils/import-formats';
import { createBatchCategorySuggester, suggestCategoryForVendor } from './categories';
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
        const cat = await resolveCategory(userId, { category_name: opts.category_name, includeArchived: true });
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

export const BULK_MAX_ITEMS = 1000;
const DEFAULT_DUPLICATE_TOLERANCE_DAYS = 3;
const INSERT_CHUNK_SIZE = 250;

const GENERIC_ACCOUNT_TOKENS = new Set([
    'account',
    'current',
    'checking',
    'chequing',
    'bank',
    'card',
    'main',
    'personal',
    'debit',
    'credit',
]);

const TRANSFER_INTENT_PATTERN =
    /\b(transfer|savings|saving|spending|top\s?up|own\s+account|pot|move|vault|isa|invest|investing|from|to)\b/i;

export interface AccountRef {
    id: string;
    name: string;
    type?: string | null;
    is_active?: boolean | null;
}

export interface DetectedTransferSuggestion {
    account: AccountRef;
    reason: string;
}

function normalizeTransferText(text: string): string {
    return text
        .toLowerCase()
        .replace(/['’`]/g, '')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function escapeRegExp(s: string): string {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Detect whether a bank statement row's vendor/description references another of the
 * user's CashCat accounts (e.g. "INDIGO STARLING spending money", "TRADING 212",
 * "Indigo Nolan Natwest", "Easy Savings").
 */
export function detectTransferTargetAccount(
    vendor: string,
    description: string | null | undefined,
    sourceAccountId: string,
    accounts: AccountRef[]
): DetectedTransferSuggestion | null {
    const rawCombined = [vendor, description].filter(Boolean).join(' ').trim();
    if (!rawCombined) return null;

    const normText = normalizeTransferText(rawCombined);
    if (!normText) return null;
    const compactText = normText.replace(/\s+/g, '');
    const hasTransferIntent = TRANSFER_INTENT_PATTERN.test(rawCombined);

    const candidates = accounts.filter((acc) => acc.id !== sourceAccountId && acc.is_active !== false);
    if (candidates.length === 0) return null;

    let best: { account: AccountRef; score: number; reason: string } | null = null;

    for (const acc of candidates) {
        const normName = normalizeTransferText(acc.name);
        if (!normName) continue;
        const compactName = normName.replace(/\s+/g, '');
        const allTokens = normName.split(' ').filter(Boolean);
        const meaningfulTokens = allTokens.filter((t) => !GENERIC_ACCOUNT_TOKENS.has(t));

        let score = 0;
        let reason = '';

        // 1. Full normalized account name appears as a phrase OR compact name (len >= 4) matches (e.g. TRADING 212 <-> Trading212)
        const phraseRe = new RegExp(`(?:^|\\s)${escapeRegExp(normName)}(?:\\s|$)`);
        if (normName.length >= 3 && phraseRe.test(normText)) {
            score = 100 + compactName.length;
            reason = `Matches your account "${acc.name}"`;
        } else if (compactName.length >= 4 && compactText.includes(compactName)) {
            score = 95 + compactName.length;
            reason = `Matches your account "${acc.name}"`;
        } else if (meaningfulTokens.length > 0) {
            // 2. All meaningful tokens appear as whole words (e.g. "Starling Current" -> "starling")
            const allMatch = meaningfulTokens.every((t) => {
                if (t.length < 3) return false;
                return new RegExp(`(?:^|\\s)${escapeRegExp(t)}(?:\\s|$)`).test(normText);
            });
            const compactMeaningful = meaningfulTokens.join('');
            const allMatchCompact =
                compactMeaningful.length >= 5 && compactText.includes(compactMeaningful);

            if (allMatch && (meaningfulTokens.length >= 2 || meaningfulTokens[0].length >= 4)) {
                // Avoid matching a lone generic word like "savings" unless it's the only savings account or paired with transfer intent
                const isLoneSavings = meaningfulTokens.length === 1 && meaningfulTokens[0] === 'savings';
                if (!isLoneSavings || hasTransferIntent) {
                    score = 80 + compactMeaningful.length;
                    reason = `Mentions "${acc.name}"`;
                }
            } else if (allMatchCompact) {
                score = 75 + compactMeaningful.length;
                reason = `Mentions "${acc.name}"`;
            } else if (hasTransferIntent && meaningfulTokens.length >= 2) {
                // 3. Multi-word account name where a distinct institution token (>= 5 chars, non-generic) + transfer words appear
                const distinctTokens = meaningfulTokens.filter((t) => t.length >= 5 && t !== 'savings' && t !== 'saving');
                const matchedDistinct = distinctTokens.find((t) =>
                    new RegExp(`(?:^|\\s)${escapeRegExp(t)}(?:\\s|$)`).test(normText)
                );
                if (matchedDistinct) {
                    score = 55 + matchedDistinct.length;
                    reason = `Mentions "${matchedDistinct}" with transfer wording (possible match for "${acc.name}")`;
                }
            }
        }

        if (score > 0 && (!best || score > best.score)) {
            best = { account: acc, score, reason };
        }
    }

    return best ? { account: best.account, reason: best.reason } : null;
}

async function fetchNearbyExistingTransactions(
    userId: string,
    minDate: string,
    maxDate: string,
    toleranceDays = DEFAULT_DUPLICATE_TOLERANCE_DAYS,
    accountIds?: string[]
): Promise<ExistingTransaction[]> {
    const supabase = getAdminClient();
    const pad = Math.max(1, toleranceDays + 1);
    const minObj = new Date(`${minDate}T00:00:00Z`);
    minObj.setUTCDate(minObj.getUTCDate() - pad);
    const maxObj = new Date(`${maxDate}T00:00:00Z`);
    maxObj.setUTCDate(maxObj.getUTCDate() + pad);

    const minStr = minObj.toISOString().slice(0, 10);
    const maxStr = maxObj.toISOString().slice(0, 10);

    const all: ExistingTransaction[] = [];
    const pageSize = 1000;

    for (let from = 0; ; from += pageSize) {
        let query = supabase
            .from('transactions')
            .select('id, date, amount, vendor, description, account_id')
            .eq('user_id', userId)
            .gte('date', minStr)
            .lte('date', maxStr);

        if (accountIds && accountIds.length > 0) {
            query = query.in('account_id', accountIds);
        }

        const { data, error } = await query.order('id').range(from, from + pageSize - 1);
        if (error) throw new ServiceError(500, 'query_failed', 'Unable to check existing transactions.', error.message);
        const chunk = (data || []) as any[];
        for (const row of chunk) {
            all.push({
                id: row.id,
                date: row.date,
                amount: Number(row.amount || 0),
                vendor: row.vendor || '',
                description: row.description || null,
                account_id: row.account_id || null,
            });
        }
        if (chunk.length < pageSize) break;
    }

    return all;
}

async function insertTransactionRowsWithFallback(
    rows: Array<Record<string, unknown>>
): Promise<{ data: any[]; error: any }> {
    const supabase = getAdminClient();
    const insertedAll: any[] = [];

    for (let offset = 0; offset < rows.length; offset += INSERT_CHUNK_SIZE) {
        const chunk = rows.slice(offset, offset + INSERT_CHUNK_SIZE);
        let res = await (supabase.from('transactions') as any).insert(chunk).select('*');
        if (
            res.error &&
            res.error.message &&
            (res.error.message.includes('source') ||
                res.error.message.includes('needs_review') ||
                res.error.message.includes('split_group_id') ||
                res.error.message.includes('recurring_id'))
        ) {
            const stripped = chunk.map((row) => {
                const copy = { ...row };
                delete copy.source;
                delete copy.needs_review;
                delete copy.split_group_id;
                delete copy.recurring_id;
                return copy;
            });
            res = await (supabase.from('transactions') as any).insert(stripped).select('*');
        }
        if (res.error) {
            return { data: insertedAll, error: res.error };
        }
        if (res.data) insertedAll.push(...res.data);
    }

    return { data: insertedAll, error: null };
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
    date_tolerance_days?: number;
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

    // Check nearby transactions for likely duplicate (default ±3d to handle settlement-date lag)
    const dateTolerance = Math.min(14, Math.max(0, Math.round(input.date_tolerance_days ?? DEFAULT_DUPLICATE_TOLERANCE_DAYS)));
    const existingNearby = await fetchNearbyExistingTransactions(userId, date, date, dateTolerance, [account.id]);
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
    const [dupCheck] = detectDuplicates([candidate], existingNearby, {
        accountId: account.id,
        dateTolerance,
    });
    const duplicateWarning = dupCheck?.isDuplicate
        ? {
            confidence: roundCurrency(dupCheck.confidence),
            day_diff: dupCheck.dayDiff ?? 0,
            reason: dupCheck.reason,
            matched_transaction: dupCheck.matchedTransaction,
        }
        : null;
    const possibleDuplicateWarning = !duplicateWarning && dupCheck?.isPossibleDuplicate
        ? {
            confidence: roundCurrency(dupCheck.confidence),
            day_diff: dupCheck.dayDiff ?? 0,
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
            ...(possibleDuplicateWarning ? { possible_duplicate_warning: possibleDuplicateWarning } : {}),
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
        ...(possibleDuplicateWarning ? { possible_duplicate_warning: possibleDuplicateWarning } : {}),
        transaction: data[0],
    };
}

export interface BulkCreateTransactionItem {
    amount: number;
    date: string;
    vendor: string;
    description?: string | null;
    type?: 'income' | 'payment' | 'starting' | 'transfer';
    category_id?: string | null;
    category_name?: string | null;
    account_id?: string | null;
    account_name?: string | null;
    to_account_id?: string | null;
    to_account_name?: string | null;
}

export interface BulkCreateTransactionsInput {
    transactions: BulkCreateTransactionItem[];
    default_account_id?: string | null;
    default_account_name?: string | null;
    skip_duplicates?: boolean;
    date_tolerance_days?: number;
    auto_categorize?: boolean;
    allow_uncategorized?: boolean;
    auto_convert_transfers?: boolean;
    idempotency_key?: string;
    needs_review?: boolean;
    source?: TransactionSource;
    dry_run?: boolean;
}

export function buildBulkItemIdempotencyId(
    userId: string,
    batchKey: string,
    kind: 'tx' | 'transfer',
    itemIndex: number
): string {
    return idempotencyUuid(userId, `bulk_${kind}:${batchKey}`, String(itemIndex));
}

export async function bulkCreateTransactions(userId: string, input: BulkCreateTransactionsInput) {
    if (!Array.isArray(input.transactions) || input.transactions.length === 0) {
        throw new ServiceError(400, 'validation_failed', 'transactions must be a non-empty array.');
    }
    if (input.transactions.length > BULK_MAX_ITEMS) {
        throw new ServiceError(400, 'validation_failed', `Maximum ${BULK_MAX_ITEMS} transactions per bulk call.`);
    }

    const supabase = getAdminClient();
    const [defaultAccount, allAccountsRes, categorySuggester] = await Promise.all([
        resolveAccount(userId, {
            account_id: input.default_account_id,
            account_name: input.default_account_name,
            fallbackToDefault: true,
        }),
        supabase
            .from('accounts')
            .select('id, name, type, is_active')
            .eq('user_id', userId),
        createBatchCategorySuggester(userId),
    ]);

    if (allAccountsRes.error) throw new ServiceError(500, 'query_failed', 'Unable to load accounts.', allAccountsRes.error.message);
    const allAccounts: AccountRef[] = (allAccountsRes.data || []) as AccountRef[];
    const accountById = new Map<string, AccountRef>(allAccounts.map((a) => [a.id, a]));
    const accountByLowerName = new Map<string, AccountRef>(
        allAccounts.map((a) => [a.name.trim().toLowerCase(), a])
    );

    const resolveAccountFast = (id?: string | null, name?: string | null): AccountRef => {
        if (id) {
            const found = accountById.get(id);
            if (!found) throw new Error(`Account '${id}' not found.`);
            return found;
        }
        if (name && name.trim()) {
            const lower = name.trim().toLowerCase();
            const exact = accountByLowerName.get(lower);
            if (exact) return exact;
            const partial = allAccounts.filter((a) => a.name.toLowerCase().includes(lower));
            if (partial.length === 1) return partial[0];
            if (partial.length > 1) {
                throw new Error(`Multiple accounts match '${name}': ${partial.map((a) => a.name).join(', ')}`);
            }
            throw new Error(`Account '${name}' not found.`);
        }
        return defaultAccount;
    };

    const categoriesByLowerName = new Map<string, { id: string; name: string }>(
        categorySuggester.categories.map((c: any) => [String(c.name).trim().toLowerCase(), { id: c.id, name: c.name }])
    );

    const resolveCategoryFast = (id?: string | null, name?: string | null): { id: string; name: string } => {
        if (id) {
            const found = categorySuggester.catById.get(id);
            if (!found) throw new Error(`Category '${id}' not found.`);
            return { id: found.id, name: found.name };
        }
        const trimmed = (name || '').trim();
        const lower = trimmed.toLowerCase();
        const exact = categoriesByLowerName.get(lower);
        if (exact) return exact;
        const partial = categorySuggester.categories.filter((c: any) =>
            String(c.name).toLowerCase().includes(lower)
        );
        if (partial.length === 1) return { id: partial[0].id, name: partial[0].name };
        if (partial.length > 1) {
            throw new Error(`Multiple categories match '${name}': ${partial.map((c: any) => c.name).join(', ')}`);
        }
        throw new Error(`Category '${name}' not found.`);
    };

    const skipDuplicates = input.skip_duplicates ?? true;
    const dateToleranceDays = Math.min(
        14,
        Math.max(0, Math.round(input.date_tolerance_days ?? DEFAULT_DUPLICATE_TOLERANCE_DAYS))
    );
    const autoCategorize = input.auto_categorize ?? true;
    const source: TransactionSource = input.source || 'mcp';
    const needsReview = input.needs_review ?? true;
    // Allow unmapped vendors to import with category_id: null when reviewing instead of dropping rows
    const allowUncategorized = input.allow_uncategorized ?? needsReview;
    const autoConvertTransfers = input.auto_convert_transfers ?? false;

    interface NormalizedTxEntry {
        index: number;
        mapped: MappedTransaction;
        type: 'income' | 'payment' | 'starting';
        accountId: string;
        accountName: string;
        categoryId: string | null;
        categoryName: string | null;
        uncategorized: boolean;
        suggestedTransfer?: {
            target_account_id: string;
            target_account_name: string;
            direction: 'outgoing' | 'incoming';
            reason: string;
        };
    }

    interface NormalizedTransferEntry {
        index: number;
        date: string;
        amount: number;
        fromAccountId: string;
        fromAccountName: string;
        toAccountId: string;
        toAccountName: string;
        description: string | null;
        vendor: string;
        autoConverted: boolean;
    }

    const validItems: NormalizedTxEntry[] = [];
    const transferItems: NormalizedTransferEntry[] = [];
    const errors: Array<{ index: number; vendor: string; error: string }> = [];
    const dates: string[] = [];

    for (let i = 0; i < input.transactions.length; i++) {
        const item = input.transactions[i];
        try {
            if (!Number.isFinite(item.amount)) {
                throw new Error('amount must be a finite number');
            }
            const date = assertValidDate(item.date, `transactions[${i}].date`);
            dates.push(date);
            const acc = resolveAccountFast(item.account_id, item.account_name);
            const vendor = (item.vendor || item.description || 'Imported Transaction').trim();

            // Explicit transfer row
            if (item.type === 'transfer') {
                if (!item.to_account_id && !item.to_account_name) {
                    throw new Error('to_account_id or to_account_name is required when type="transfer".');
                }
                const targetAcc = resolveAccountFast(item.to_account_id, item.to_account_name);
                if (targetAcc.id === acc.id) {
                    throw new Error('Transfer source and destination accounts must be different.');
                }
                const absAmount = roundCurrency(Math.abs(item.amount));
                if (absAmount <= 0) {
                    throw new Error('Transfer amount must be greater than 0.');
                }
                const isIncoming = item.amount > 0;
                transferItems.push({
                    index: i,
                    date,
                    amount: absAmount,
                    fromAccountId: isIncoming ? targetAcc.id : acc.id,
                    fromAccountName: isIncoming ? targetAcc.name : acc.name,
                    toAccountId: isIncoming ? acc.id : targetAcc.id,
                    toAccountName: isIncoming ? acc.name : targetAcc.name,
                    description: (item.description || vendor || null)?.trim() || null,
                    vendor,
                    autoConverted: false,
                });
                continue;
            }

            const type: 'income' | 'payment' | 'starting' = item.type || 'payment';
            const amount = normalizeAmountSign(item.amount, type);
            const hasExplicitCategory = Boolean(item.category_id || item.category_name);

            // Detect possible internal transfer when no explicit category was specified
            const transferMatch =
                !hasExplicitCategory && type !== 'starting'
                    ? detectTransferTargetAccount(vendor, item.description, acc.id, allAccounts)
                    : null;

            if (transferMatch && autoConvertTransfers) {
                const absAmount = roundCurrency(Math.abs(amount));
                if (absAmount > 0) {
                    const isIncoming = type === 'income';
                    transferItems.push({
                        index: i,
                        date,
                        amount: absAmount,
                        fromAccountId: isIncoming ? transferMatch.account.id : acc.id,
                        fromAccountName: isIncoming ? transferMatch.account.name : acc.name,
                        toAccountId: isIncoming ? acc.id : transferMatch.account.id,
                        toAccountName: isIncoming ? acc.name : transferMatch.account.name,
                        description: (item.description || vendor || null)?.trim() || null,
                        vendor,
                        autoConverted: true,
                    });
                    continue;
                }
            }

            let cat: { id: string; name: string } | null = null;
            if (hasExplicitCategory) {
                cat = resolveCategoryFast(item.category_id, item.category_name);
            } else if (type === 'payment' && autoCategorize) {
                cat = categorySuggester.suggest(vendor, item.description);
            }

            if (type === 'payment' && !cat && !allowUncategorized) {
                throw new Error(
                    `Could not resolve category for "${vendor}". Provide category_name/category_id or set allow_uncategorized=true.`
                );
            }

            validItems.push({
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
                uncategorized: type === 'payment' && !cat,
                ...(transferMatch
                    ? {
                        suggestedTransfer: {
                            target_account_id: transferMatch.account.id,
                            target_account_name: transferMatch.account.name,
                            direction: type === 'income' ? 'incoming' : 'outgoing',
                            reason: transferMatch.reason,
                        },
                    }
                    : {}),
            });
        } catch (err) {
            errors.push({
                index: i,
                vendor: item.vendor || '',
                error: err instanceof Error ? err.message : 'Invalid transaction item',
            });
        }
    }

    if (input.idempotency_key != null && (typeof input.idempotency_key !== 'string' || !input.idempotency_key.trim())) {
        throw new ServiceError(400, 'validation_failed', 'Provide a non-empty batch key.');
    }
    const batchIdempotencyKey = input.idempotency_key?.trim() || undefined;
    const existingByIdempotencyId = new Map<string, any>();
    const existingTransferByIdempotencyId = new Map<string, any>();

    if (batchIdempotencyKey) {
        if (validItems.length > 0) {
            const candidateTxIds = validItems.map((entry) =>
                buildBulkItemIdempotencyId(userId, batchIdempotencyKey, 'tx', entry.index)
            );
            for (let offset = 0; offset < candidateTxIds.length; offset += INSERT_CHUNK_SIZE) {
                const slice = candidateTxIds.slice(offset, offset + INSERT_CHUNK_SIZE);
                const { data: existingRows, error } = await supabase
                    .from('transactions')
                    .select('*')
                    .eq('user_id', userId)
                    .in('id', slice);
                if (error) throw new ServiceError(500, 'query_failed', 'Unable to check batch retries.', error.message);
                for (const row of (existingRows || []) as any[]) {
                    existingByIdempotencyId.set(row.id, row);
                }
            }
        }
        if (transferItems.length > 0) {
            const candidateTransferIds = transferItems.map((tr) =>
                buildBulkItemIdempotencyId(userId, batchIdempotencyKey, 'transfer', tr.index)
            );
            for (let offset = 0; offset < candidateTransferIds.length; offset += INSERT_CHUNK_SIZE) {
                const slice = candidateTransferIds.slice(offset, offset + INSERT_CHUNK_SIZE);
                const { data: existingRows, error } = await supabase
                    .from('transfers')
                    .select('*')
                    .eq('user_id', userId)
                    .in('id', slice);
                if (error) throw new ServiceError(500, 'query_failed', 'Unable to check batch retries.', error.message);
                for (const row of (existingRows || []) as any[]) {
                    existingTransferByIdempotencyId.set(row.id, row);
                }
            }
        }
    }

    const replayedTxRows: any[] = [];
    const replayedTransferRows: any[] = [];
    const nonReplayedValidItems: NormalizedTxEntry[] = [];
    for (const entry of validItems) {
        if (batchIdempotencyKey) {
            const detId = buildBulkItemIdempotencyId(userId, batchIdempotencyKey, 'tx', entry.index);
            const existingRow = existingByIdempotencyId.get(detId);
            if (existingRow) {
                replayedTxRows.push(existingRow);
                continue;
            }
        }
        nonReplayedValidItems.push(entry);
    }

    const nonReplayedTransferItems: NormalizedTransferEntry[] = [];
    for (const tr of transferItems) {
        if (batchIdempotencyKey) {
            const detId = buildBulkItemIdempotencyId(userId, batchIdempotencyKey, 'transfer', tr.index);
            const existingRow = existingTransferByIdempotencyId.get(detId);
            if (existingRow) {
                replayedTransferRows.push(existingRow);
                continue;
            }
        }
        nonReplayedTransferItems.push(tr);
    }

    const sortedDates = dates.slice().sort();
    const touchedAccountIds = Array.from(new Set(nonReplayedValidItems.map((v) => v.accountId)));

    const existingNearby =
        sortedDates.length > 0 && nonReplayedValidItems.length > 0
            ? await fetchNearbyExistingTransactions(
                userId,
                sortedDates[0],
                sortedDates[sortedDates.length - 1],
                dateToleranceDays,
                touchedAccountIds
            )
            : [];

    // Run duplicate detection scoped per account so transactions in one account never collide with another
    const dbDupResultsByValidIdx = new Map<number, ReturnType<typeof detectDuplicates>[number]>();
    const indicesByAccount = new Map<string, number[]>();
    for (let idx = 0; idx < nonReplayedValidItems.length; idx++) {
        const accId = nonReplayedValidItems[idx].accountId;
        if (!indicesByAccount.has(accId)) indicesByAccount.set(accId, []);
        indicesByAccount.get(accId)!.push(idx);
    }

    const internalDups = new Set<number>();
    for (const [accId, idxs] of indicesByAccount.entries()) {
        const subMapped = idxs.map((idx) => nonReplayedValidItems[idx].mapped);
        for (const localIndex of detectInternalDuplicates(subMapped)) internalDups.add(idxs[localIndex]);
        const subResults = detectDuplicates(subMapped, existingNearby, {
            accountId: accId,
            dateTolerance: dateToleranceDays,
        });
        for (let j = 0; j < idxs.length; j++) {
            dbDupResultsByValidIdx.set(idxs[j], subResults[j]);
        }
    }



    const toInsert: Array<{ item: NormalizedTxEntry; payload: Record<string, unknown> }> = [];
    const duplicates: Array<{
        index: number;
        vendor: string;
        date: string;
        amount: number;
        confidence: number;
        day_diff?: number;
        reason: string;
        matched_transaction_id?: string;
        matched_date?: string;
        matched_vendor?: string;
    }> = [];
    const possibleDuplicates: Array<{
        index: number;
        vendor: string;
        date: string;
        amount: number;
        confidence: number;
        day_diff?: number;
        reason: string;
        matched_transaction_id?: string;
        matched_date?: string;
        matched_vendor?: string;
    }> = [];
    const suggestedTransfers: Array<{
        index: number;
        date: string;
        vendor: string;
        description: string | null;
        amount: number;
        source_account_id: string;
        source_account_name: string;
        suggested_target_account_id: string;
        suggested_target_account_name: string;
        suggested_direction: 'outgoing' | 'incoming';
        reason: string;
    }> = [];

    for (let idx = 0; idx < nonReplayedValidItems.length; idx++) {
        const entry = nonReplayedValidItems[idx];
        const dbDup = dbDupResultsByValidIdx.get(idx);
        const isInternalDup = internalDups.has(idx);

        if (dbDup?.isDuplicate || isInternalDup) {
            duplicates.push({
                index: entry.index,
                vendor: entry.mapped.vendor,
                date: entry.mapped.date,
                amount: entry.mapped.amount,
                confidence: isInternalDup ? 1 : roundCurrency(dbDup?.confidence ?? 0.8),
                day_diff: isInternalDup ? 0 : dbDup?.dayDiff,
                reason: isInternalDup
                    ? 'Duplicate within submitted batch'
                    : (dbDup?.reason || 'Likely duplicate of existing transaction'),
                matched_transaction_id: dbDup?.matchedTransaction?.id,
                matched_date: dbDup?.matchedTransaction?.date,
                matched_vendor: dbDup?.matchedTransaction?.vendor,
            });
            if (skipDuplicates) continue;
        } else if (dbDup?.isPossibleDuplicate && dbDup.matchedTransaction) {
            possibleDuplicates.push({
                index: entry.index,
                vendor: entry.mapped.vendor,
                date: entry.mapped.date,
                amount: entry.mapped.amount,
                confidence: roundCurrency(dbDup.confidence),
                day_diff: dbDup.dayDiff,
                reason: dbDup.reason || 'Possible duplicate (same amount within date tolerance)',
                matched_transaction_id: dbDup.matchedTransaction.id,
                matched_date: dbDup.matchedTransaction.date,
                matched_vendor: dbDup.matchedTransaction.vendor,
            });
        }

        if (entry.suggestedTransfer) {
            suggestedTransfers.push({
                index: entry.index,
                date: entry.mapped.date,
                vendor: entry.mapped.vendor,
                description: entry.mapped.description || null,
                amount: entry.mapped.amount,
                source_account_id: entry.accountId,
                source_account_name: entry.accountName,
                suggested_target_account_id: entry.suggestedTransfer.target_account_id,
                suggested_target_account_name: entry.suggestedTransfer.target_account_name,
                suggested_direction: entry.suggestedTransfer.direction,
                reason: entry.suggestedTransfer.reason,
            });
        }

        const deterministicId = batchIdempotencyKey
            ? buildBulkItemIdempotencyId(userId, batchIdempotencyKey, 'tx', entry.index)
            : undefined;

        toInsert.push({
            item: entry,
            payload: {
                ...(deterministicId ? { id: deterministicId } : {}),
                user_id: userId,
                account_id: entry.accountId,
                amount: entry.mapped.amount,
                date: entry.mapped.date,
                vendor: entry.mapped.vendor,
                description: entry.mapped.description || null,
                type: entry.type,
                category_id: entry.categoryId,
                source,
                needs_review: needsReview || entry.uncategorized,
                created_at: new Date().toISOString(),
            },
        });
    }

    // Deduplicate explicit/auto-converted transfer rows against existing transfers (±dateToleranceDays)
    const transfersToInsert: NormalizedTransferEntry[] = [];
    const duplicateTransfers: Array<{
        index: number;
        date: string;
        amount: number;
        from_account_name: string;
        to_account_name: string;
        matched_transfer_id?: string;
        reason: string;
    }> = [];

    if (nonReplayedTransferItems.length > 0 && sortedDates.length > 0) {
        const pad = Math.max(1, dateToleranceDays + 1);
        const minObj = new Date(`${sortedDates[0]}T00:00:00Z`);
        minObj.setUTCDate(minObj.getUTCDate() - pad);
        const maxObj = new Date(`${sortedDates[sortedDates.length - 1]}T00:00:00Z`);
        maxObj.setUTCDate(maxObj.getUTCDate() + pad);

        const existingTList = [];
        for (let offset = 0; ; offset += 1000) {
            const { data, error } = await supabase
                .from('transfers')
                .select('id, date, amount, from_account_id, to_account_id')
                .eq('user_id', userId)
                .gte('date', minObj.toISOString().slice(0, 10))
                .lte('date', maxObj.toISOString().slice(0, 10))
                .order('id')
                .range(offset, offset + 999);
            if (error) throw new ServiceError(500, 'query_failed', 'Unable to check transfers.', error.message);
            existingTList.push(...(data ?? []));
            if (!data || data.length < 1000) break;
        }
        const matchedTransferIds = new Set<string>();

        for (const tr of nonReplayedTransferItems) {
            const [y, m, d] = tr.date.split('-').map(Number);
            const trUtc = Date.UTC(y, m - 1, d);
            const found = existingTList.find((ex) => {
                if (matchedTransferIds.has(ex.id)) return false;
                if (ex.from_account_id !== tr.fromAccountId || ex.to_account_id !== tr.toAccountId) return false;
                if (Math.abs(Number(ex.amount) - tr.amount) >= 0.01) return false;
                const [ey, em, ed] = String(ex.date).split('-').map(Number);
                const diff = Math.round(Math.abs(Date.UTC(ey, em - 1, ed) - trUtc) / 86_400_000);
                return diff <= dateToleranceDays;
            });

            if (found) {
                matchedTransferIds.add(found.id);
                duplicateTransfers.push({
                    index: tr.index,
                    date: tr.date,
                    amount: tr.amount,
                    from_account_name: tr.fromAccountName,
                    to_account_name: tr.toAccountName,
                    matched_transfer_id: found.id,
                    reason: `Matches existing transfer on ${found.date}`,
                });
                if (skipDuplicates) continue;
            }
            transfersToInsert.push(tr);
        }
    }

    const uncategorizedCount = toInsert.filter(({ item }) => item.uncategorized).length;
    const idempotentReplayCount = replayedTxRows.length + replayedTransferRows.length;

    if (input.dry_run) {
        return {
            dry_run: true,
            settings: {
                date_tolerance_days: dateToleranceDays,
                skip_duplicates: skipDuplicates,
                auto_categorize: autoCategorize,
                allow_uncategorized: allowUncategorized,
                auto_convert_transfers: autoConvertTransfers,
                ...(batchIdempotencyKey ? { idempotency_key: batchIdempotencyKey } : {}),
            },
            summary: {
                submitted: input.transactions.length,
                ready_to_insert: toInsert.length,
                ready_transfers: transfersToInsert.length,
                ...(idempotentReplayCount > 0 ? { idempotent_replays: idempotentReplayCount } : {}),
                uncategorized_count: uncategorizedCount,
                duplicates_detected: duplicates.length + duplicateTransfers.length,
                possible_duplicates_detected: possibleDuplicates.length,
                suggested_transfers_count: suggestedTransfers.length,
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
                uncategorized: item.uncategorized,
                description: payload.description,
                ...(item.suggestedTransfer ? { suggested_transfer: item.suggestedTransfer } : {}),
            })),
            ...(transfersToInsert.length > 0
                ? {
                    preview_transfers: transfersToInsert.map((tr) => ({
                        index: tr.index,
                        date: tr.date,
                        amount: tr.amount,
                        from_account_name: tr.fromAccountName,
                        to_account_name: tr.toAccountName,
                        description: tr.description,
                        auto_converted: tr.autoConverted,
                    })),
                }
                : {}),
            duplicates,
            possible_duplicates: possibleDuplicates,
            suggested_transfers: suggestedTransfers,
            ...(duplicateTransfers.length > 0 ? { duplicate_transfers: duplicateTransfers } : {}),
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

    let insertedTransfers: any[] = [];
    if (transfersToInsert.length > 0) {
        for (let offset = 0; offset < transfersToInsert.length; offset += INSERT_CHUNK_SIZE) {
            const chunk = transfersToInsert.slice(offset, offset + INSERT_CHUNK_SIZE).map((tr) => {
                const detId = batchIdempotencyKey
                    ? buildBulkItemIdempotencyId(userId, batchIdempotencyKey, 'transfer', tr.index)
                    : undefined;
                return {
                    ...(detId ? { id: detId } : {}),
                    user_id: userId,
                    from_account_id: tr.fromAccountId,
                    to_account_id: tr.toAccountId,
                    amount: tr.amount,
                    date: tr.date,
                    description: tr.description,
                };
            });
            const { data, error } = await (supabase.from('transfers') as any).insert(chunk).select('*');
            if (error) {
                throw new ServiceError(400, 'insert_failed', 'Failed to bulk insert transfers.', error.message);
            }
            if (data) insertedTransfers.push(...data);
        }
    }

    const allReturnedTx = [...replayedTxRows, ...insertedRows];
    const allReturnedTransfers = [...replayedTransferRows, ...insertedTransfers];

    return {
        created: insertedRows.length > 0 || insertedTransfers.length > 0,
        ...(idempotentReplayCount > 0 && insertedRows.length === 0 && insertedTransfers.length === 0
            ? { idempotent_replay: true }
            : {}),
        summary: {
            submitted: input.transactions.length,
            inserted: insertedRows.length,
            transfers_inserted: insertedTransfers.length,
            ...(idempotentReplayCount > 0 ? { idempotent_replays: idempotentReplayCount } : {}),
            uncategorized_count: uncategorizedCount,
            skipped_duplicates: skipDuplicates ? duplicates.length + duplicateTransfers.length : 0,
            possible_duplicates_detected: possibleDuplicates.length,
            suggested_transfers_count: suggestedTransfers.length,
            errors: errors.length,
        },
        transactions: allReturnedTx,
        ...(allReturnedTransfers.length > 0 ? { transfers: allReturnedTransfers } : {}),
        duplicates,
        possible_duplicates: possibleDuplicates,
        suggested_transfers: suggestedTransfers,
        ...(duplicateTransfers.length > 0 ? { duplicate_transfers: duplicateTransfers } : {}),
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
        const existingCategoryId = (existing as any).category_id as string | null;
        const cat = await resolveCategory(userId, {
            category_id: input.category_id,
            category_name: input.category_name,
            includeArchived: true,
        });
        if (cat.is_archived && cat.id !== existingCategoryId) {
            throw new ServiceError(
                400,
                'category_archived',
                `Category '${cat.name}' is archived. Restore it before assigning transactions to it.`
            );
        }
        updates.category_id = cat.id;
        if (cat.is_archived) {
            const nextDate = (updates.date as string | undefined) || String((existing as any).date);
            const cutoffMonth = archiveCutoffMonth(cat.archived_at);
            if (cutoffMonth && nextDate.slice(0, 7) > cutoffMonth) {
                throw new ServiceError(
                    400,
                    'validation_failed',
                    `Category '${cat.name}' is archived. Transactions in it cannot be moved past ${cutoffMonth}.`
                );
            }
        }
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
