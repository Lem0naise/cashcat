import { getAdminClient } from '@/lib/auth-api';
import {
    assertValidDate,
    getTodayDate,
    resolveAccount,
    roundCurrency,
    ServiceError,
} from './helpers';

export interface ListAccountsOptions {
    include_balance?: boolean;
    as_of_date?: string;
    is_active?: boolean;
    type?: string;
    q?: string;
}

export async function listAccounts(userId: string, opts: ListAccountsOptions = {}) {
    const supabase = getAdminClient();
    const includeBalance = opts.include_balance ?? true;
    const asOfDate = includeBalance ? (opts.as_of_date ? assertValidDate(opts.as_of_date, 'as_of_date') : getTodayDate()) : null;

    let query = supabase
        .from('accounts')
        .select('id, name, type, is_default, is_active, created_at')
        .eq('user_id', userId)
        .order('name', { ascending: true });

    if (opts.is_active !== undefined) query = query.eq('is_active', opts.is_active);
    if (opts.type) query = query.eq('type', opts.type);
    if (opts.q) query = query.ilike('name', `%${opts.q}%`);

    const { data, error } = await query;
    if (error) {
        throw new ServiceError(500, 'query_failed', 'Failed to fetch accounts', error.message);
    }

    const rows = (data || []) as Array<Record<string, any>>;
    if (!includeBalance || rows.length === 0 || !asOfDate) {
        return rows;
    }

    const accountIds = rows.map((r) => r.id);

    // Paginate transactions and transfers so accounts with >1,000 rows keep exact balances
    // and accurate latest_transaction_date / transaction_count.
    const fetchAllAccountTx = async () => {
        const all: Array<{ account_id: string | null; amount: number; date: string | null }> = [];
        const pageSize = 1000;
        for (let from = 0; ; from += pageSize) {
            const { data: page, error: pageErr } = await supabase
                .from('transactions')
                .select('account_id, amount, date')
                .eq('user_id', userId)
                .in('account_id', accountIds)
                .lte('date', asOfDate)
                .range(from, from + pageSize - 1);
            if (pageErr) {
                throw new ServiceError(500, 'query_failed', 'Failed to calculate account balances', pageErr.message);
            }
            const chunk = (page || []) as Array<{ account_id: string | null; amount: number; date: string | null }>;
            all.push(...chunk);
            if (chunk.length < pageSize) break;
        }
        return all;
    };

    const fetchAllTransfers = async () => {
        const all: Array<{ from_account_id: string; to_account_id: string; amount: number }> = [];
        const pageSize = 1000;
        for (let from = 0; ; from += pageSize) {
            const { data: page, error: pageErr } = await supabase
                .from('transfers')
                .select('from_account_id, to_account_id, amount')
                .eq('user_id', userId)
                .lte('date', asOfDate)
                .range(from, from + pageSize - 1);
            if (pageErr) {
                throw new ServiceError(500, 'query_failed', 'Failed to calculate transfer balances', pageErr.message);
            }
            const chunk = (page || []) as Array<{ from_account_id: string; to_account_id: string; amount: number }>;
            all.push(...chunk);
            if (chunk.length < pageSize) break;
        }
        return all;
    };

    const [allTx, allTransfers] = await Promise.all([fetchAllAccountTx(), fetchAllTransfers()]);

    const balances = new Map<string, number>();
    const latestTxDates = new Map<string, string | null>();
    const txCounts = new Map<string, number>();
    for (const id of accountIds) {
        balances.set(id, 0);
        latestTxDates.set(id, null);
        txCounts.set(id, 0);
    }

    for (const tx of allTx) {
        if (!tx.account_id || !balances.has(tx.account_id)) continue;
        balances.set(tx.account_id, (balances.get(tx.account_id) || 0) + Number(tx.amount || 0));
        txCounts.set(tx.account_id, (txCounts.get(tx.account_id) || 0) + 1);
        if (tx.date) {
            const currentLatest = latestTxDates.get(tx.account_id);
            if (!currentLatest || tx.date > currentLatest) {
                latestTxDates.set(tx.account_id, tx.date);
            }
        }
    }

    for (const transfer of allTransfers) {
        const amount = Number(transfer.amount || 0);
        if (balances.has(transfer.from_account_id)) {
            balances.set(transfer.from_account_id, (balances.get(transfer.from_account_id) || 0) - amount);
        }
        if (balances.has(transfer.to_account_id)) {
            balances.set(transfer.to_account_id, (balances.get(transfer.to_account_id) || 0) + amount);
        }
    }

    return rows.map((row) => ({
        ...row,
        balance: roundCurrency(balances.get(row.id) || 0),
        as_of_date: asOfDate,
        latest_transaction_date: latestTxDates.get(row.id) ?? null,
        transaction_count: txCounts.get(row.id) ?? 0,
    }));
}

export interface CreateAccountInput {
    name: string;
    type?: string;
    is_default?: boolean;
    starting_balance?: number;
    starting_date?: string;
    dry_run?: boolean;
}

export async function createAccount(userId: string, input: CreateAccountInput) {
    const name = input.name?.trim();
    if (!name) {
        throw new ServiceError(400, 'validation_failed', 'Account name is required.');
    }

    const type = (input.type || 'checking').trim();
    const startingBalance = input.starting_balance !== undefined ? Number(input.starting_balance) : undefined;
    if (startingBalance !== undefined && !Number.isFinite(startingBalance)) {
        throw new ServiceError(400, 'validation_failed', 'starting_balance must be a finite number.');
    }
    const startingDate = input.starting_date
        ? assertValidDate(input.starting_date, 'starting_date')
        : getTodayDate();

    const supabase = getAdminClient();

    // If user has no accounts yet, automatically default the first one
    const { data: existingAccounts } = await supabase
        .from('accounts')
        .select('id')
        .eq('user_id', userId);
    const shouldBeDefault = input.is_default ?? ((existingAccounts || []).length === 0);

    const payload = {
        user_id: userId,
        name,
        type,
        is_default: shouldBeDefault,
        is_active: true,
    };

    if (input.dry_run) {
        return {
            dry_run: true,
            account: payload,
            starting_transaction:
                startingBalance !== undefined && startingBalance !== 0
                    ? { amount: startingBalance, date: startingDate, type: 'starting', vendor: 'Starting Balance' }
                    : null,
        };
    }

    if (shouldBeDefault) {
        await (supabase
            .from('accounts') as any)
            .update({ is_default: false })
            .eq('user_id', userId);
    }

    const { data, error } = await (supabase
        .from('accounts') as any)
        .insert(payload)
        .select('*')
        .single();

    if (error || !data) {
        throw new ServiceError(400, 'insert_failed', 'Failed to create account.', error?.message);
    }

    let startingTransaction = null;
    if (startingBalance !== undefined && startingBalance !== 0) {
        const { data: txData, error: txError } = await (supabase
            .from('transactions') as any)
            .insert({
                user_id: userId,
                account_id: data.id,
                amount: startingBalance,
                date: startingDate,
                vendor: 'Starting Balance',
                description: `Starting balance for ${name}`,
                type: 'starting',
                category_id: null,
                created_at: new Date().toISOString(),
            })
            .select('*')
            .single();
        if (!txError) {
            startingTransaction = txData;
        }
    }

    return {
        created: true,
        account: data,
        starting_transaction: startingTransaction,
    };
}

export interface UpdateAccountInput {
    account_id?: string;
    account_name?: string;
    name?: string;
    type?: string;
    is_default?: boolean;
    is_active?: boolean;
    dry_run?: boolean;
}

export async function updateAccount(userId: string, input: UpdateAccountInput) {
    const existing = await resolveAccount(userId, {
        account_id: input.account_id,
        account_name: input.account_name,
    });

    const updates: Record<string, unknown> = {};
    if (input.name !== undefined) {
        const trimmed = input.name.trim();
        if (!trimmed) throw new ServiceError(400, 'validation_failed', 'Account name cannot be empty.');
        updates.name = trimmed;
    }
    if (input.type !== undefined) updates.type = input.type.trim();
    if (input.is_default !== undefined) updates.is_default = input.is_default;
    if (input.is_active !== undefined) updates.is_active = input.is_active;

    if (Object.keys(updates).length === 0) {
        throw new ServiceError(400, 'validation_failed', 'No update fields provided.');
    }

    if (input.dry_run) {
        return { dry_run: true, account_id: existing.id, updates };
    }

    const supabase = getAdminClient();
    if (updates.is_default === true) {
        await (supabase
            .from('accounts') as any)
            .update({ is_default: false })
            .eq('user_id', userId)
            .neq('id', existing.id);
    }

    const { data, error } = await (supabase
        .from('accounts') as any)
        .update(updates)
        .eq('id', existing.id)
        .eq('user_id', userId)
        .select('*')
        .single();

    if (error || !data) {
        throw new ServiceError(400, 'update_failed', 'Failed to update account.', error?.message);
    }

    return { updated: true, account: data };
}

export interface DeleteAccountInput {
    account_id?: string;
    account_name?: string;
    archive_if_in_use?: boolean;
    dry_run?: boolean;
}

export async function deleteAccount(userId: string, input: DeleteAccountInput) {
    const existing = await resolveAccount(userId, {
        account_id: input.account_id,
        account_name: input.account_name,
    });

    const supabase = getAdminClient();
    const [{ count: txCount }, { count: transferCount }] = await Promise.all([
        supabase
            .from('transactions')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', userId)
            .eq('account_id', existing.id),
        supabase
            .from('transfers')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', userId)
            .or(`from_account_id.eq.${existing.id},to_account_id.eq.${existing.id}`),
    ]);

    const inUse = (txCount || 0) > 0 || (transferCount || 0) > 0;
    if (inUse && !input.archive_if_in_use) {
        throw new ServiceError(
            409,
            'account_in_use',
            `Account '${existing.name}' has ${txCount || 0} transactions and ${transferCount || 0} transfers. Pass archive_if_in_use=true to archive it instead of deleting.`
        );
    }

    if (input.dry_run) {
        return {
            dry_run: true,
            account: existing,
            action: inUse ? 'archive' : 'delete',
            transaction_count: txCount || 0,
            transfer_count: transferCount || 0,
        };
    }

    if (inUse) {
        const { data, error } = await (supabase
            .from('accounts') as any)
            .update({ is_active: false, is_default: false })
            .eq('id', existing.id)
            .eq('user_id', userId)
            .select('*')
            .single();

        if (error) {
            throw new ServiceError(400, 'update_failed', 'Failed to archive account.', error.message);
        }
        return { archived: true, deleted: false, account: data };
    }

    const { error } = await supabase
        .from('accounts')
        .delete()
        .eq('id', existing.id)
        .eq('user_id', userId);

    if (error) {
        throw new ServiceError(400, 'delete_failed', 'Failed to delete account.', error.message);
    }

    return { deleted: true, archived: false, id: existing.id, name: existing.name };
}
