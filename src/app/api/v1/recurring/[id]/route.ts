import { hasScope, verifyApiKey } from '@/lib/auth-api';
import {
    deleteRecurringTransaction,
    ServiceError,
    updateRecurringTransaction,
} from '@/lib/cashcat-service';
import { NextRequest } from 'next/server';
import { apiData, apiError, parseBooleanParam, UUID_REGEX } from '../../_helpers';

export async function PATCH(
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
) {
    const auth = await verifyApiKey(request);
    if (!auth.isValid) return apiError(401, 'unauthorized', auth.error);
    if (!hasScope(auth, 'mcp:write')) return apiError(403, 'insufficient_scope', 'This API key is read-only.');

    const { id } = await context.params;
    if (!UUID_REGEX.test(id)) return apiError(400, 'invalid_parameter', 'Invalid recurring transaction id UUID.');

    const dryRunParsed = parseBooleanParam(new URL(request.url).searchParams.get('dry_run'), 'dry_run', false);
    if (!dryRunParsed.ok) return dryRunParsed.response;

    let body: Record<string, any>;
    try {
        body = await request.json();
    } catch {
        return apiError(400, 'invalid_body', 'Invalid JSON body.');
    }

    try {
        const result = await updateRecurringTransaction(auth.userId, {
            id,
            vendor: body.vendor,
            amount: body.amount !== undefined ? Number(body.amount) : undefined,
            type: body.type,
            description: body.description,
            category_id: body.category_id,
            category_name: body.category_name,
            account_id: body.account_id,
            account_name: body.account_name,
            frequency: body.frequency,
            next_date: body.next_date,
            end_date: body.end_date,
            auto_post: body.auto_post,
            is_active: body.is_active,
            skip_next: body.skip_next,
            dry_run: body.dry_run ?? dryRunParsed.value,
        });
        return apiData(result);
    } catch (err) {
        if (err instanceof ServiceError) return apiError(err.status, err.code, err.message, err.details);
        return apiError(400, 'update_failed', err instanceof Error ? err.message : 'Failed to update recurring transaction');
    }
}

export async function DELETE(
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
) {
    const auth = await verifyApiKey(request);
    if (!auth.isValid) return apiError(401, 'unauthorized', auth.error);
    if (!hasScope(auth, 'mcp:write')) return apiError(403, 'insufficient_scope', 'This API key is read-only.');

    const { id } = await context.params;
    if (!UUID_REGEX.test(id)) return apiError(400, 'invalid_parameter', 'Invalid recurring transaction id UUID.');

    const dryRunParsed = parseBooleanParam(new URL(request.url).searchParams.get('dry_run'), 'dry_run', false);
    if (!dryRunParsed.ok) return dryRunParsed.response;

    try {
        const result = await deleteRecurringTransaction(auth.userId, { id, dry_run: dryRunParsed.value });
        return apiData(result);
    } catch (err) {
        if (err instanceof ServiceError) return apiError(err.status, err.code, err.message, err.details);
        return apiError(400, 'delete_failed', err instanceof Error ? err.message : 'Failed to delete recurring transaction');
    }
}
