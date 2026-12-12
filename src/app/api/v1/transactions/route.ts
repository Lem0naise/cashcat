import { getAdminClient, hasScope, verifyApiKey } from '@/lib/auth-api';
import { trackServerEvent } from '@/lib/analytics';
import {
    createTransaction,
    normalizeFlexibleDate,
    parseBankNotification,
    parseFlexibleAmount,
    ServiceError,
} from '@/lib/cashcat-service';
import { NextRequest } from 'next/server';
import {
    apiData,
    apiError,
    listMeta,
    MONTH_REGEX,
    parseBooleanParam,
    parseDateParam,
    parseEnumParam,
    parseFieldsParam,
    parseNumberParam,
    parsePagination,
    parseUuidParam,
} from '../_helpers';

const TRANSACTION_FIELDS = [
    'id',
    'account_id',
    'amount',
    'category_id',
    'created_at',
    'date',
    'description',
    'needs_review',
    'recurring_id',
    'source',
    'split_group_id',
    'type',
    'user_id',
    'vendor',
    'vendor_id',
] as const;
const TRANSACTION_SORT_FIELDS = ['date', 'created_at', 'amount', 'vendor', 'type'] as const;
const ORDER_FIELDS = ['asc', 'desc'] as const;
const INCLUDE_FIELDS = ['account', 'category', 'vendor'] as const;
const TRANSACTION_TYPES = ['income', 'payment', 'starting'] as const;

function getMonthDateRange(month: string) {
    const startDate = `${month}-01`;
    const monthDate = new Date(`${month}-01T00:00:00.000Z`);
    monthDate.setUTCMonth(monthDate.getUTCMonth() + 1);
    monthDate.setUTCDate(0);
    const endDate = monthDate.toISOString().slice(0, 10);
    return { startDate, endDate };
}

function parseInclude(includeRaw: string | null): { value?: string[]; error?: string } {
    if (!includeRaw) return { value: [] };
    const parsed = includeRaw
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean);
    const invalid = parsed.find((part) => !INCLUDE_FIELDS.includes(part as typeof INCLUDE_FIELDS[number]));
    if (invalid) return { error: `Invalid include value '${invalid}'. Allowed: ${INCLUDE_FIELDS.join(', ')}` };
    return { value: Array.from(new Set(parsed)) };
}

function buildSelectClause(baseFields: string[], includes: string[]) {
    const fields = [...baseFields];
    if (includes.includes('account')) {
        fields.push('account:accounts(id,name,type)');
    }
    if (includes.includes('category')) {
        fields.push('category:categories(id,name,group)');
    }
    if (includes.includes('vendor')) {
        fields.push('vendor_details:vendors(id,name)');
    }
    return fields.join(',');
}

export async function GET(request: NextRequest) {
    const auth = await verifyApiKey(request);

    if (!auth.isValid) {
        return apiError(401, 'unauthorized', auth.error);
    }

    const { searchParams } = new URL(request.url);
    const month = searchParams.get('month');
    let startDate = searchParams.get('start_date');
    let endDate = searchParams.get('end_date');
    const descriptionContains = searchParams.get('description_contains');
    const vendorSearch = searchParams.get('vendor');

    const categoryIdParsed = parseUuidParam(searchParams.get('category_id'), 'category_id');
    if (!categoryIdParsed.ok) return categoryIdParsed.response;
    const accountIdParsed = parseUuidParam(searchParams.get('account_id'), 'account_id');
    if (!accountIdParsed.ok) return accountIdParsed.response;
    const vendorIdParsed = parseUuidParam(searchParams.get('vendor_id'), 'vendor_id');
    if (!vendorIdParsed.ok) return vendorIdParsed.response;

    const typeParsed = parseEnumParam(searchParams.get('type'), 'type', TRANSACTION_TYPES);
    if (!typeParsed.ok) return typeParsed.response;

    const amountMinParsed = parseNumberParam(searchParams.get('amount_min'), 'amount_min');
    if (!amountMinParsed.ok) return amountMinParsed.response;
    const amountMaxParsed = parseNumberParam(searchParams.get('amount_max'), 'amount_max');
    if (!amountMaxParsed.ok) return amountMaxParsed.response;

    if (amountMinParsed.value !== null && amountMaxParsed.value !== null && amountMinParsed.value > amountMaxParsed.value) {
        return apiError(400, 'invalid_parameter', 'amount_min cannot be greater than amount_max.');
    }

    const sortParsed = parseEnumParam(searchParams.get('sort'), 'sort', TRANSACTION_SORT_FIELDS);
    if (!sortParsed.ok) return sortParsed.response;
    const orderParsed = parseEnumParam(searchParams.get('order'), 'order', ORDER_FIELDS);
    if (!orderParsed.ok) return orderParsed.response;

    const fieldsParsed = parseFieldsParam(searchParams.get('fields'), TRANSACTION_FIELDS);
    if (!fieldsParsed.ok) return fieldsParsed.response;

    const includeParsed = parseInclude(searchParams.get('include'));
    if (includeParsed.error) {
        return apiError(400, 'invalid_parameter', includeParsed.error);
    }
    const includes = includeParsed.value || [];

    const paginationParsed = parsePagination({
        limitRaw: searchParams.get('limit'),
        offsetRaw: searchParams.get('offset'),
        cursorRaw: searchParams.get('cursor'),
        defaultLimit: 100,
        maxLimit: 1000,
    });
    if (!paginationParsed.ok) return paginationParsed.response;

    if (month && (startDate || endDate)) {
        return apiError(400, 'invalid_parameter', "Use either month or start_date/end_date, not both.");
    }

    if (month) {
        if (!MONTH_REGEX.test(month)) {
            return apiError(400, 'invalid_parameter', 'Invalid month format. Use YYYY-MM.');
        }
        const monthRange = getMonthDateRange(month);
        startDate = monthRange.startDate;
        endDate = monthRange.endDate;
    }

    const parsedStartDate = parseDateParam(startDate, 'start_date');
    if (!parsedStartDate.ok) return parsedStartDate.response;
    const parsedEndDate = parseDateParam(endDate, 'end_date');
    if (!parsedEndDate.ok) return parsedEndDate.response;

    if (parsedStartDate.value && parsedEndDate.value && parsedStartDate.value > parsedEndDate.value) {
        return apiError(400, 'invalid_parameter', 'start_date cannot be after end_date.');
    }

    const selectedFields = fieldsParsed.value || [...TRANSACTION_FIELDS];
    const internalFields = Array.from(new Set(['id', ...selectedFields]));
    const selectClause = buildSelectClause(internalFields, includes);

    const supabase = getAdminClient();
    const { limit, offset } = paginationParsed.value;
    const sortField = sortParsed.value || 'date';
    const sortAscending = (orderParsed.value || 'desc') === 'asc';

    let query = supabase
        .from('transactions')
        .select(selectClause, { count: 'exact' })
        .eq('user_id', auth.userId);

    if (parsedStartDate.value) query = query.gte('date', parsedStartDate.value);
    if (parsedEndDate.value) query = query.lte('date', parsedEndDate.value);
    if (categoryIdParsed.value) query = query.eq('category_id', categoryIdParsed.value);
    if (accountIdParsed.value) query = query.eq('account_id', accountIdParsed.value);
    if (vendorIdParsed.value) query = query.eq('vendor_id', vendorIdParsed.value);
    if (typeParsed.value) query = query.eq('type', typeParsed.value);
    if (descriptionContains) query = query.ilike('description', `%${descriptionContains}%`);
    if (vendorSearch) query = query.ilike('vendor', `%${vendorSearch}%`);
    if (amountMinParsed.value !== null) query = query.gte('amount', amountMinParsed.value);
    if (amountMaxParsed.value !== null) query = query.lte('amount', amountMaxParsed.value);

    const { data, error, count } = await query
        .order(sortField, { ascending: sortAscending, nullsFirst: true })
        .range(offset, offset + limit - 1);

    if (error) {
        return apiError(500, 'query_failed', 'Failed to fetch transactions', error.message);
    }

    let rows = (data || []) as Record<string, any>[];
    if (fieldsParsed.value) {
        rows = rows.map((row) => {
            const output: Record<string, unknown> = {};
            for (const field of fieldsParsed.value || []) output[field] = row[field];
            if (includes.includes('account')) output.account = row.account;
            if (includes.includes('category')) output.category = row.category;
            if (includes.includes('vendor')) output.vendor_details = row.vendor_details;
            return output;
        });
    }

    return apiData(
        rows,
        listMeta({
            total: count || 0,
            returned: rows.length,
            limit,
            offset,
            extra: {
                sort: sortField,
                order: sortAscending ? 'asc' : 'desc',
                includes,
                month: month || null,
                start_date: parsedStartDate.value,
                end_date: parsedEndDate.value,
            },
        })
    );
}

export async function POST(request: NextRequest) {
    const auth = await verifyApiKey(request);
    if (!auth.isValid) {
        return apiError(401, 'unauthorized', auth.error);
    }
    if (!hasScope(auth, 'mcp:write')) {
        return apiError(403, 'insufficient_scope', 'This API key is read-only. Create a read_write key to create transactions.');
    }

    const dryRunParsed = parseBooleanParam(new URL(request.url).searchParams.get('dry_run'), 'dry_run', false);
    if (!dryRunParsed.ok) return dryRunParsed.response;
    const dryRun = dryRunParsed.value;

    let body: Record<string, any>;
    try {
        const parsed = await request.json();
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            return apiError(400, 'invalid_body', 'JSON body must be an object.');
        }
        body = parsed as Record<string, any>;
    } catch {
        return apiError(400, 'invalid_body', 'Invalid JSON body.');
    }

    const idempotencyKey = request.headers.get('idempotency-key') || body.idempotency_key;
    if (typeof idempotencyKey === 'string' && idempotencyKey.length > 200) {
        return apiError(400, 'invalid_parameter', 'Idempotency-Key must be 200 characters or fewer.');
    }

    // Mobile automation support:
    // 1. Android MacroDroid / Tasker bank notification text (Monzo, Starling, Chase, Revolut, etc.)
    let parsedAmount = parseFlexibleAmount(body.amount);
    let vendor: string | null =
        typeof body.vendor === 'string' && body.vendor.trim()
            ? body.vendor.trim()
            : typeof body.merchant === 'string' && body.merchant.trim()
                ? body.merchant.trim()
                : null;
    let description: string | null = typeof body.description === 'string' ? body.description.trim() : null;
    let txType: 'income' | 'payment' | 'starting' | undefined = body.type;
    let isShortcutAutomation = Boolean(body.merchant || body.card || body.notification_text || body.source === 'shortcut');

    if (typeof body.notification_text === 'string' && body.notification_text.trim()) {
        const parsedNotif = parseBankNotification(body.notification_text, body.notification_title);
        if (!parsedNotif) {
            return apiError(
                422,
                'notification_unparsed',
                'Could not extract a transaction amount from notification_text. Non-transaction alerts can be ignored.'
            );
        }
        parsedAmount = parsedAmount ?? parsedNotif.amount;
        vendor = vendor || parsedNotif.vendor;
        description = description || parsedNotif.description;
        txType = txType || parsedNotif.type;
        isShortcutAutomation = true;
    }

    // 2. Apple Pay Shortcut aliases: `card` -> soft-matched account_name (falls back to default if card name not in CashCat)
    let accountName: string | null =
        typeof body.account_name === 'string' && body.account_name.trim() ? body.account_name.trim() : null;
    if (!accountName && !body.account_id && typeof body.card === 'string' && body.card.trim()) {
        const supabase = getAdminClient();
        const { data: accounts } = await supabase
            .from('accounts')
            .select('name')
            .eq('user_id', auth.userId);
        const cardNeedle = body.card.trim().toLowerCase();
        const matched = (accounts || []).find(
            (a: any) =>
                a.name.toLowerCase() === cardNeedle ||
                a.name.toLowerCase().includes(cardNeedle) ||
                cardNeedle.includes(a.name.toLowerCase())
        );
        if (matched) accountName = matched.name;
    }

    try {
        const date = normalizeFlexibleDate(body.date);
        const result = await createTransaction(auth.userId, {
            amount: parsedAmount ?? undefined,
            date,
            vendor,
            description,
            type: txType || 'payment',
            category_id: body.category_id,
            category_name: body.category_name,
            account_id: body.account_id,
            account_name: accountName,
            vendor_id: body.vendor_id,
            splits: Array.isArray(body.splits) ? body.splits : undefined,
            source: isShortcutAutomation ? 'shortcut' : (body.source || 'api'),
            needs_review: body.needs_review ?? (isShortcutAutomation ? true : undefined),
            idempotency_key: typeof idempotencyKey === 'string' ? idempotencyKey : undefined,
            skip_if_duplicate: Boolean(body.skip_if_duplicate),
            allow_uncategorized: body.allow_uncategorized ?? true,
            dry_run: body.dry_run ?? dryRun,
        });

        if ((result as any).created && !(result as any).dry_run) {
            const isNotification = Boolean(typeof body.notification_text === 'string' && body.notification_text.trim());
            const channel = isNotification
                ? 'android_notification'
                : isShortcutAutomation
                    ? 'apple_pay'
                    : 'api';
            trackServerEvent(
                channel === 'api' ? 'api_transaction_created' : 'mobile_autolog_logged',
                { channel, is_split: Boolean((result as any).is_split) },
                '/api/v1/transactions'
            );
        }

        const primaryPayload = (result as any).transaction ?? result;
        return apiData(primaryPayload, {
            created: (result as any).created ?? false,
            dry_run: (result as any).dry_run ?? false,
            idempotent_replay: (result as any).idempotent_replay ?? false,
            is_split: (result as any).is_split ?? false,
            resolved_account: (result as any).resolved_account ?? null,
            resolved_category: (result as any).resolved_category ?? null,
            duplicate_warning: (result as any).duplicate_warning ?? null,
        });
    } catch (err) {
        if (err instanceof ServiceError) {
            return apiError(err.status, err.code, err.message, err.details);
        }
        return apiError(400, 'insert_failed', err instanceof Error ? err.message : 'Failed to create transaction.');
    }
}
