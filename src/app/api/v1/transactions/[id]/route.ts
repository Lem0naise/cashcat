import { getAdminClient, hasScope, verifyApiKey } from '@/lib/auth-api';
import { deleteTransaction, ServiceError, updateTransaction } from '@/lib/cashcat-service';
import { NextRequest } from 'next/server';
import { apiData, apiError, parseBooleanParam, UUID_REGEX } from '../../_helpers';

export async function GET(
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
) {
    const auth = await verifyApiKey(request);
    if (!auth.isValid) return apiError(401, 'unauthorized', auth.error);

    const { id } = await context.params;
    if (!UUID_REGEX.test(id)) return apiError(400, 'invalid_parameter', 'Invalid transaction id UUID.');

    const supabase = getAdminClient();
    const { data, error } = await supabase
        .from('transactions')
        .select('*, account:accounts(id,name,type), category:categories(id,name,group)')
        .eq('id', id)
        .eq('user_id', auth.userId)
        .maybeSingle();

    if (error) return apiError(500, 'query_failed', 'Failed to fetch transaction', error.message);
    if (!data) return apiError(404, 'not_found', 'Transaction not found.');

    return apiData(data);
}

export async function PATCH(
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
) {
    const auth = await verifyApiKey(request);
    if (!auth.isValid) return apiError(401, 'unauthorized', auth.error);
    if (!hasScope(auth, 'mcp:write')) {
        return apiError(403, 'insufficient_scope', 'This API key is read-only. Create a read_write key to modify transactions.');
    }

    const { id } = await context.params;
    if (!UUID_REGEX.test(id)) return apiError(400, 'invalid_parameter', 'Invalid transaction id UUID.');

    const dryRunParsed = parseBooleanParam(new URL(request.url).searchParams.get('dry_run'), 'dry_run', false);
    if (!dryRunParsed.ok) return dryRunParsed.response;

    let body: Record<string, any>;
    try {
        body = await request.json();
    } catch {
        return apiError(400, 'invalid_body', 'Invalid JSON body.');
    }

    try {
        const result = await updateTransaction(auth.userId, {
            id,
            amount: body.amount,
            date: body.date,
            vendor: body.vendor,
            description: body.description,
            type: body.type,
            category_id: body.category_id,
            category_name: body.category_name,
            account_id: body.account_id,
            account_name: body.account_name,
            needs_review: body.needs_review,
            dry_run: dryRunParsed.value,
        });
        return apiData(result);
    } catch (err) {
        if (err instanceof ServiceError) return apiError(err.status, err.code, err.message, err.details);
        return apiError(500, 'update_failed', err instanceof Error ? err.message : 'Failed to update transaction');
    }
}

export async function DELETE(
    request: NextRequest,
    context: { params: Promise<{ id: string }> }
) {
    const auth = await verifyApiKey(request);
    if (!auth.isValid) return apiError(401, 'unauthorized', auth.error);
    if (!hasScope(auth, 'mcp:write')) {
        return apiError(403, 'insufficient_scope', 'This API key is read-only. Create a read_write key to delete transactions.');
    }

    const { id } = await context.params;
    if (!UUID_REGEX.test(id)) return apiError(400, 'invalid_parameter', 'Invalid transaction id UUID.');

    const dryRunParsed = parseBooleanParam(new URL(request.url).searchParams.get('dry_run'), 'dry_run', false);
    if (!dryRunParsed.ok) return dryRunParsed.response;

    try {
        const result = await deleteTransaction(auth.userId, { id, dry_run: dryRunParsed.value });
        return apiData(result);
    } catch (err) {
        if (err instanceof ServiceError) return apiError(err.status, err.code, err.message, err.details);
        return apiError(500, 'delete_failed', err instanceof Error ? err.message : 'Failed to delete transaction');
    }
}
