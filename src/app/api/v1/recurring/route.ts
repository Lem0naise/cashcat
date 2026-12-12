import { hasScope, verifyApiKey } from '@/lib/auth-api';
import {
    createRecurringTransaction,
    listRecurringTransactions,
    ServiceError,
} from '@/lib/cashcat-service';
import { NextRequest } from 'next/server';
import { apiData, apiError, parseBooleanParam } from '../_helpers';

export async function GET(request: NextRequest) {
    const auth = await verifyApiKey(request);
    if (!auth.isValid) return apiError(401, 'unauthorized', auth.error);

    const { searchParams } = new URL(request.url);
    const onlyDueParsed = parseBooleanParam(searchParams.get('only_due'), 'only_due', false);
    if (!onlyDueParsed.ok) return onlyDueParsed.response;

    const isActiveParam = searchParams.get('is_active');
    let isActive: boolean | undefined;
    if (isActiveParam !== null) {
        const parsed = parseBooleanParam(isActiveParam, 'is_active', true);
        if (!parsed.ok) return parsed.response;
        isActive = parsed.value;
    }

    try {
        const rows = await listRecurringTransactions(auth.userId, {
            is_active: isActive,
            only_due: onlyDueParsed.value,
            as_of_date: searchParams.get('as_of_date') || undefined,
            frequency: (searchParams.get('frequency') as any) || undefined,
        });
        return apiData(rows, { total: rows.length, returned: rows.length });
    } catch (err) {
        if (err instanceof ServiceError) return apiError(err.status, err.code, err.message, err.details);
        return apiError(500, 'query_failed', err instanceof Error ? err.message : 'Failed to fetch recurring transactions');
    }
}

export async function POST(request: NextRequest) {
    const auth = await verifyApiKey(request);
    if (!auth.isValid) return apiError(401, 'unauthorized', auth.error);
    if (!hasScope(auth, 'mcp:write')) {
        return apiError(403, 'insufficient_scope', 'This API key is read-only.');
    }

    const dryRunParsed = parseBooleanParam(new URL(request.url).searchParams.get('dry_run'), 'dry_run', false);
    if (!dryRunParsed.ok) return dryRunParsed.response;

    let body: Record<string, any>;
    try {
        body = await request.json();
    } catch {
        return apiError(400, 'invalid_body', 'Invalid JSON body.');
    }

    try {
        const result = await createRecurringTransaction(auth.userId, {
            vendor: body.vendor,
            amount: Number(body.amount),
            frequency: body.frequency,
            next_date: body.next_date,
            end_date: body.end_date,
            type: body.type,
            description: body.description,
            category_id: body.category_id,
            category_name: body.category_name,
            account_id: body.account_id,
            account_name: body.account_name,
            auto_post: body.auto_post,
            dry_run: body.dry_run ?? dryRunParsed.value,
        });
        return apiData(result);
    } catch (err) {
        if (err instanceof ServiceError) return apiError(err.status, err.code, err.message, err.details);
        return apiError(400, 'insert_failed', err instanceof Error ? err.message : 'Failed to create recurring transaction');
    }
}
