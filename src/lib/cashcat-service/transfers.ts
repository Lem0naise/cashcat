import { getAdminClient } from '@/lib/auth-api';
import {
    assertValidDate,
    assertValidMonth,
    getMonthBounds,
    idempotencyUuid,
    resolveAccount,
    roundCurrency,
    ServiceError,
} from './helpers';

export async function listTransfers(
    userId: string,
    opts: { month?: string; start_date?: string; end_date?: string; account_id?: string; account_name?: string; limit?: number; offset?: number } = {}
) {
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

    let accountId = opts.account_id;
    if (!accountId && opts.account_name) {
        const acc = await resolveAccount(userId, { account_name: opts.account_name });
        accountId = acc.id;
    }

    const limit = Math.min(1000, Math.max(1, opts.limit ?? 100));
    const offset = Math.max(0, opts.offset ?? 0);

    let query = supabase
        .from('transfers')
        .select(
            'id, user_id, from_account_id, to_account_id, amount, date, description, created_at, from_account:accounts!transfers_from_account_id_fkey(id,name,type), to_account:accounts!transfers_to_account_id_fkey(id,name,type)',
            { count: 'exact' }
        )
        .eq('user_id', userId);

    if (startDate) query = query.gte('date', startDate);
    if (endDate) query = query.lte('date', endDate);
    if (accountId) query = query.or(`from_account_id.eq.${accountId},to_account_id.eq.${accountId}`);

    const { data, error, count } = await query
        .order('date', { ascending: false })
        .range(offset, offset + limit - 1);

    if (error) {
        throw new ServiceError(500, 'query_failed', 'Failed to fetch transfers', error.message);
    }

    return {
        transfers: (data || []) as Record<string, any>[],
        total: count || 0,
        limit,
        offset,
    };
}

export interface CreateTransferInput {
    from_account_id?: string;
    from_account_name?: string;
    to_account_id?: string;
    to_account_name?: string;
    amount: number;
    date: string;
    description?: string | null;
    idempotency_key?: string;
    dry_run?: boolean;
}

export async function createTransfer(userId: string, input: CreateTransferInput) {
    const amount = roundCurrency(Number(input.amount));
    if (!Number.isFinite(amount) || amount <= 0) {
        throw new ServiceError(400, 'validation_failed', 'Transfer amount must be a positive number.');
    }
    const date = assertValidDate(input.date, 'date');

    const [fromAcc, toAcc] = await Promise.all([
        resolveAccount(userId, { account_id: input.from_account_id, account_name: input.from_account_name }),
        resolveAccount(userId, { account_id: input.to_account_id, account_name: input.to_account_name }),
    ]);

    if (fromAcc.id === toAcc.id) {
        throw new ServiceError(400, 'validation_failed', 'from_account and to_account must be different.');
    }

    const supabase = getAdminClient();
    const insertId = input.idempotency_key
        ? idempotencyUuid(userId, 'transfers:post', input.idempotency_key)
        : undefined;

    if (insertId) {
        const { data: existing } = await supabase
            .from('transfers')
            .select('*')
            .eq('id', insertId)
            .eq('user_id', userId)
            .maybeSingle();
        if (existing) {
            return { created: false, idempotent_replay: true, transfer: existing };
        }
    }

    const payload = {
        ...(insertId ? { id: insertId } : {}),
        user_id: userId,
        from_account_id: fromAcc.id,
        to_account_id: toAcc.id,
        amount,
        date,
        description: input.description?.trim() || null,
        created_at: new Date().toISOString(),
    };

    if (input.dry_run) {
        return {
            dry_run: true,
            from_account: { id: fromAcc.id, name: fromAcc.name },
            to_account: { id: toAcc.id, name: toAcc.name },
            transfer: payload,
        };
    }

    const { data, error } = await (supabase
        .from('transfers') as any)
        .insert(payload)
        .select('*')
        .single();

    if (error || !data) {
        throw new ServiceError(400, 'insert_failed', 'Failed to create transfer.', error?.message);
    }

    return {
        created: true,
        from_account: { id: fromAcc.id, name: fromAcc.name },
        to_account: { id: toAcc.id, name: toAcc.name },
        transfer: data,
    };
}

export interface UpdateTransferInput {
    id: string;
    from_account_id?: string;
    from_account_name?: string;
    to_account_id?: string;
    to_account_name?: string;
    amount?: number;
    date?: string;
    description?: string | null;
    dry_run?: boolean;
}

export async function updateTransfer(userId: string, input: UpdateTransferInput) {
    if (!input.id) throw new ServiceError(400, 'validation_failed', 'Transfer id is required.');

    const supabase = getAdminClient();
    const { data: existing, error: fetchErr } = await supabase
        .from('transfers')
        .select('*')
        .eq('id', input.id)
        .eq('user_id', userId)
        .maybeSingle();

    if (fetchErr || !existing) {
        throw new ServiceError(404, 'not_found', `Transfer '${input.id}' not found.`);
    }

    const updates: Record<string, unknown> = {};
    if (input.from_account_id || input.from_account_name) {
        const fromAcc = await resolveAccount(userId, {
            account_id: input.from_account_id,
            account_name: input.from_account_name,
        });
        updates.from_account_id = fromAcc.id;
    }
    if (input.to_account_id || input.to_account_name) {
        const toAcc = await resolveAccount(userId, {
            account_id: input.to_account_id,
            account_name: input.to_account_name,
        });
        updates.to_account_id = toAcc.id;
    }

    const effectiveFrom = (updates.from_account_id as string) || (existing as any).from_account_id;
    const effectiveTo = (updates.to_account_id as string) || (existing as any).to_account_id;
    if (effectiveFrom === effectiveTo) {
        throw new ServiceError(400, 'validation_failed', 'from_account and to_account must be different.');
    }

    if (input.amount !== undefined) {
        const amount = roundCurrency(Number(input.amount));
        if (!Number.isFinite(amount) || amount <= 0) {
            throw new ServiceError(400, 'validation_failed', 'Transfer amount must be positive.');
        }
        updates.amount = amount;
    }
    if (input.date !== undefined) updates.date = assertValidDate(input.date, 'date');
    if (input.description !== undefined) updates.description = input.description?.trim() || null;

    if (Object.keys(updates).length === 0) {
        throw new ServiceError(400, 'validation_failed', 'No update fields provided.');
    }

    if (input.dry_run) {
        return { dry_run: true, id: input.id, updates };
    }

    const { data, error } = await (supabase
        .from('transfers') as any)
        .update(updates)
        .eq('id', input.id)
        .eq('user_id', userId)
        .select('*')
        .single();

    if (error || !data) {
        throw new ServiceError(400, 'update_failed', 'Failed to update transfer.', error?.message);
    }

    return { updated: true, transfer: data };
}

export async function deleteTransfer(userId: string, input: { id: string; dry_run?: boolean }) {
    if (!input.id) throw new ServiceError(400, 'validation_failed', 'Transfer id is required.');

    const supabase = getAdminClient();
    const { data: existing, error: fetchErr } = await supabase
        .from('transfers')
        .select('*')
        .eq('id', input.id)
        .eq('user_id', userId)
        .maybeSingle();

    if (fetchErr || !existing) {
        throw new ServiceError(404, 'not_found', `Transfer '${input.id}' not found.`);
    }

    if (input.dry_run) {
        return { dry_run: true, transfer: existing };
    }

    const { error } = await supabase
        .from('transfers')
        .delete()
        .eq('id', input.id)
        .eq('user_id', userId);

    if (error) {
        throw new ServiceError(400, 'delete_failed', 'Failed to delete transfer.', error.message);
    }

    return { deleted: true, id: input.id, deleted_transfer: existing };
}
