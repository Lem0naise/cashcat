import { hasScope, verifyApiKey } from '@/lib/auth-api';
import { processDueRecurring, ServiceError } from '@/lib/cashcat-service';
import { NextRequest } from 'next/server';
import { apiData, apiError, parseBooleanParam } from '../../_helpers';

export async function POST(request: NextRequest) {
    const auth = await verifyApiKey(request);
    if (!auth.isValid) return apiError(401, 'unauthorized', auth.error);
    if (!hasScope(auth, 'mcp:write')) return apiError(403, 'insufficient_scope', 'This API key is read-only.');

    const dryRunParsed = parseBooleanParam(new URL(request.url).searchParams.get('dry_run'), 'dry_run', false);
    if (!dryRunParsed.ok) return dryRunParsed.response;

    let body: Record<string, any> = {};
    try {
        body = await request.json();
    } catch {
        // Empty body is fine — defaults to processing all due up to today
    }

    try {
        const result = await processDueRecurring(auth.userId, {
            as_of_date: body.as_of_date,
            ids: Array.isArray(body.ids) ? body.ids : undefined,
            auto_post_only: body.auto_post_only,
            dry_run: body.dry_run ?? dryRunParsed.value,
        });
        return apiData(result);
    } catch (err) {
        if (err instanceof ServiceError) return apiError(err.status, err.code, err.message, err.details);
        return apiError(500, 'process_failed', err instanceof Error ? err.message : 'Failed to process recurring transactions');
    }
}
