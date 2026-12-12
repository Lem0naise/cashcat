import { hasScope, verifyApiKey } from '@/lib/auth-api';
import { bulkCreateTransactions, ServiceError } from '@/lib/cashcat-service';
import { NextRequest } from 'next/server';
import { apiData, apiError, parseBooleanParam } from '../../_helpers';

export async function POST(request: NextRequest) {
    const auth = await verifyApiKey(request);
    if (!auth.isValid) return apiError(401, 'unauthorized', auth.error);
    if (!hasScope(auth, 'mcp:write')) {
        return apiError(403, 'insufficient_scope', 'This API key is read-only. Create a read_write key to import transactions.');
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
        const result = await bulkCreateTransactions(auth.userId, {
            transactions: body.transactions,
            default_account_id: body.default_account_id,
            default_account_name: body.default_account_name,
            skip_duplicates: body.skip_duplicates,
            date_tolerance_days: body.date_tolerance_days,
            auto_categorize: body.auto_categorize,
            allow_uncategorized: body.allow_uncategorized,
            auto_convert_transfers: body.auto_convert_transfers,
            idempotency_key: body.idempotency_key,
            needs_review: body.needs_review,
            source: 'api',
            dry_run: body.dry_run ?? dryRunParsed.value,
        });
        return apiData(result);
    } catch (err) {
        if (err instanceof ServiceError) return apiError(err.status, err.code, err.message, err.details);
        return apiError(500, 'bulk_insert_failed', err instanceof Error ? err.message : 'Failed to import transactions');
    }
}
