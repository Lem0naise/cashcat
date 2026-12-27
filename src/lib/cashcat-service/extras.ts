import { getAdminClient } from '@/lib/auth-api';
import { listAccounts } from './accounts';
import { listAssignments } from './assignments';
import { getBudgetLeft, listCategories, listGroups } from './categories';
import {
    assertValidDate,
    assertValidMonth,
    getCurrentMonth,
    getTodayDate,
    resolveAccount,
    resolveCategory,
    roundCurrency,
    ServiceError,
} from './helpers';
import { createTransaction, listTransactions } from './transactions';
import { listTransfers } from './transfers';

function sumNumbers(values: number[]) {
    return roundCurrency(values.reduce((acc, v) => acc + v, 0));
}

// ── Vendors & Mappings ───────────────────────────────────────────────────────

export async function listVendors(userId: string, q?: string) {
    const supabase = getAdminClient();
    let query = supabase
        .from('vendors')
        .select('id, name, created_at')
        .eq('user_id', userId)
        .order('name');
    if (q) query = query.ilike('name', `%${q}%`);
    const { data, error } = await query;
    if (error) throw new ServiceError(500, 'query_failed', 'Failed to fetch vendors', error.message);
    return (data || []) as Array<Record<string, any>>;
}

export async function manageVendor(
    userId: string,
    input: { action: 'create' | 'rename' | 'delete'; vendor_id?: string; name?: string; new_name?: string }
) {
    const supabase = getAdminClient();

    if (input.action === 'create') {
        const name = input.name?.trim();
        if (!name) throw new ServiceError(400, 'validation_failed', 'Vendor name is required.');
        const { data, error } = await (supabase.from('vendors') as any)
            .insert({ user_id: userId, name })
            .select('*')
            .single();
        if (error?.code === '23505') {
            // A concurrent import or another spelling may already own this name.
            const pattern = name.replace(/[\\%_]/g, char => '\\' + char);
            const { data: existing } = await supabase.from('vendors').select('*')
                .eq('user_id', userId).ilike('name', pattern).maybeSingle();
            if (existing) return { created: false, vendor: existing };
        }
        if (error) throw new ServiceError(400, 'insert_failed', 'Failed to create vendor.', error.message);
        return { created: true, vendor: data };
    }

    if (!input.vendor_id) {
        throw new ServiceError(400, 'validation_failed', 'vendor_id is required for rename/delete.');
    }

    if (input.action === 'rename') {
        const newName = input.new_name?.trim();
        if (!newName) throw new ServiceError(400, 'validation_failed', 'new_name is required.');
        const { data, error } = await (supabase.from('vendors') as any)
            .update({ name: newName })
            .eq('id', input.vendor_id)
            .eq('user_id', userId)
            .select('*')
            .single();
        if (error) throw new ServiceError(400, 'update_failed', 'Failed to rename vendor.', error.message);
        return { updated: true, vendor: data };
    }

    const { error } = await supabase
        .from('vendors')
        .delete()
        .eq('id', input.vendor_id)
        .eq('user_id', userId);
    if (error) throw new ServiceError(400, 'delete_failed', 'Failed to delete vendor.', error.message);
    return { deleted: true, id: input.vendor_id };
}

export async function listVendorMappings(userId: string) {
    const supabase = getAdminClient();
    const { data, error } = await supabase
        .from('import_mappings')
        .select('id, match_type, match_value, match_normalized, category_id, group_id, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
    if (error) throw new ServiceError(500, 'query_failed', 'Failed to fetch vendor mappings', error.message);
    return (data || []) as Array<Record<string, any>>;
}

export async function setVendorMapping(
    userId: string,
    input: { vendor_pattern: string; category_id?: string; category_name?: string }
) {
    const pattern = input.vendor_pattern?.trim();
    if (!pattern) throw new ServiceError(400, 'validation_failed', 'vendor_pattern is required.');

    const category = await resolveCategory(userId, {
        category_id: input.category_id,
        category_name: input.category_name,
    });
    const normalized = pattern.toLowerCase().trim();

    const supabase = getAdminClient();
    // Replace any existing mapping for the same normalized pattern
    await supabase
        .from('import_mappings')
        .delete()
        .eq('user_id', userId)
        .eq('match_type', 'vendor')
        .eq('match_normalized', normalized);

    const { data, error } = await (supabase.from('import_mappings') as any)
        .insert({
            user_id: userId,
            match_type: 'vendor',
            match_value: pattern,
            match_normalized: normalized,
            category_id: category.id,
            group_id: category.group,
        })
        .select('*')
        .single();

    if (error) throw new ServiceError(400, 'insert_failed', 'Failed to save vendor mapping.', error.message);
    return { saved: true, mapping: data, category };
}

// ── Bank Reconciliations ─────────────────────────────────────────────────────

export async function listReconciliations(userId: string, accountId?: string) {
    const supabase = getAdminClient();
    let query = supabase
        .from('bank_reconciliations')
        .select('id, account_id, reconciled_at, bank_balance, cashcat_balance, created_at')
        .eq('user_id', userId)
        .order('reconciled_at', { ascending: false })
        .limit(50);
    if (accountId) query = query.eq('account_id', accountId);
    const { data, error } = await query;
    if (error) throw new ServiceError(500, 'query_failed', 'Failed to fetch reconciliations', error.message);
    return (data || []) as Array<Record<string, any>>;
}

export async function reconcileAccount(
    userId: string,
    input: {
        account_id?: string;
        account_name?: string;
        bank_balance: number;
        as_of_date?: string;
        create_adjustment?: boolean;
        adjustment_vendor?: string;
        adjustment_description?: string;
        adjustment_category_id?: string | null;
        adjustment_category_name?: string | null;
        dry_run?: boolean;
    }
) {
    const bankBalance = roundCurrency(Number(input.bank_balance));
    if (!Number.isFinite(bankBalance)) {
        throw new ServiceError(400, 'validation_failed', 'bank_balance must be a finite number.');
    }

    const account = await resolveAccount(userId, {
        account_id: input.account_id,
        account_name: input.account_name,
        fallbackToDefault: true,
    });
    const asOfDate = input.as_of_date ? assertValidDate(input.as_of_date, 'as_of_date') : getTodayDate();

    const accountsWithBal = await listAccounts(userId, { include_balance: true, as_of_date: asOfDate });
    const matched = accountsWithBal.find((a) => a.id === account.id);
    const previousCashcatBalance = roundCurrency(Number(matched?.balance ?? 0));
    const originalDiscrepancy = roundCurrency(bankBalance - previousCashcatBalance);
    const shouldAdjust = Boolean(input.create_adjustment) && Math.abs(originalDiscrepancy) >= 0.01;

    const adjustmentType: 'income' | 'payment' = originalDiscrepancy > 0 ? 'income' : 'payment';
    const adjustmentVendor = (input.adjustment_vendor || 'Balance Adjustment').trim();
    const adjustmentDescription = (
        input.adjustment_description ||
        `Reconciliation adjustment for ${account.name} (bank ${bankBalance.toFixed(2)} vs CashCat ${previousCashcatBalance.toFixed(2)})`
    ).trim();

    if (input.dry_run) {
        let adjustmentPreview: Record<string, unknown> | null = null;
        if (shouldAdjust) {
            const adjDry = await createTransaction(userId, {
                amount: Math.abs(originalDiscrepancy),
                date: asOfDate,
                vendor: adjustmentVendor,
                description: adjustmentDescription,
                type: adjustmentType,
                account_id: account.id,
                category_id: input.adjustment_category_id,
                category_name: input.adjustment_category_name,
                allow_uncategorized: true,
                source: 'mcp',
                needs_review: false,
                dry_run: true,
            });
            adjustmentPreview = (adjDry as any).transaction ?? adjDry;
        }

        return {
            dry_run: true,
            account: { id: account.id, name: account.name },
            as_of_date: asOfDate,
            bank_balance: bankBalance,
            cashcat_balance: previousCashcatBalance,
            discrepancy: originalDiscrepancy,
            is_matched: shouldAdjust ? true : Math.abs(originalDiscrepancy) < 0.01,
            ...(shouldAdjust
                ? {
                    projected_cashcat_balance: bankBalance,
                    adjustment_preview: adjustmentPreview,
                }
                : {}),
        };
    }

    let adjustmentTransaction: Record<string, unknown> | null = null;
    if (shouldAdjust) {
        const adjResult = await createTransaction(userId, {
            amount: Math.abs(originalDiscrepancy),
            date: asOfDate,
            vendor: adjustmentVendor,
            description: adjustmentDescription,
            type: adjustmentType,
            account_id: account.id,
            category_id: input.adjustment_category_id,
            category_name: input.adjustment_category_name,
            allow_uncategorized: true,
            source: 'mcp',
            needs_review: false,
            dry_run: false,
        });
        adjustmentTransaction = (adjResult as any).transaction ?? null;
    }

    const finalCashcatBalance = shouldAdjust ? bankBalance : previousCashcatBalance;
    const finalDiscrepancy = roundCurrency(bankBalance - finalCashcatBalance);

    const payload = {
        user_id: userId,
        account_id: account.id,
        reconciled_at: new Date().toISOString(),
        bank_balance: bankBalance,
        cashcat_balance: finalCashcatBalance,
    };

    const supabase = getAdminClient();
    const { data, error } = await (supabase.from('bank_reconciliations') as any)
        .insert(payload)
        .select('*')
        .single();

    if (error) throw new ServiceError(400, 'insert_failed', 'Failed to record reconciliation.', error.message);

    return {
        reconciled: true,
        account: { id: account.id, name: account.name },
        as_of_date: asOfDate,
        bank_balance: bankBalance,
        cashcat_balance: finalCashcatBalance,
        previous_cashcat_balance: previousCashcatBalance,
        discrepancy: finalDiscrepancy,
        original_discrepancy: originalDiscrepancy,
        is_matched: Math.abs(finalDiscrepancy) < 0.01,
        ...(adjustmentTransaction ? { adjustment_transaction: adjustmentTransaction } : {}),
        reconciliation: data,
    };
}

// ── Monthly Notes & User Settings ────────────────────────────────────────────

export async function getMonthNote(userId: string, month?: string) {
    const targetMonth = month ? assertValidMonth(month) : getCurrentMonth();
    const supabase = getAdminClient();
    const { data, error } = await supabase
        .from('information')
        .select('month, reminder, created_at')
        .eq('user_id', userId)
        .eq('month', targetMonth)
        .maybeSingle();
    if (error) throw new ServiceError(500, 'query_failed', 'Failed to fetch monthly note', error.message);
    return { month: targetMonth, reminder: (data as any)?.reminder ?? null };
}

export async function setMonthNote(userId: string, input: { month?: string; reminder: string | null }) {
    const targetMonth = input.month ? assertValidMonth(input.month) : getCurrentMonth();
    const supabase = getAdminClient();

    const { data: existing } = await supabase
        .from('information')
        .select('month')
        .eq('user_id', userId)
        .eq('month', targetMonth)
        .maybeSingle();

    if (existing) {
        const { data, error } = await (supabase.from('information') as any)
            .update({ reminder: input.reminder })
            .eq('user_id', userId)
            .eq('month', targetMonth)
            .select('month, reminder')
            .single();
        if (error) throw new ServiceError(400, 'update_failed', 'Failed to update monthly note.', error.message);
        return { saved: true, ...data };
    }

    const { data, error } = await (supabase.from('information') as any)
        .insert({ user_id: userId, month: targetMonth, reminder: input.reminder })
        .select('month, reminder')
        .single();
    if (error) throw new ServiceError(400, 'insert_failed', 'Failed to save monthly note.', error.message);
    return { saved: true, ...data };
}

export async function getSettings(userId: string) {
    const supabase = getAdminClient();
    const { data, error } = await supabase
        .from('settings')
        .select('id, currency, landing, is_onboarded')
        .eq('id', userId)
        .maybeSingle();
    if (error) throw new ServiceError(500, 'query_failed', 'Failed to fetch settings', error.message);
    return data || { id: userId, currency: 'GBP', landing: null, is_onboarded: true };
}

export async function updateSettings(userId: string, input: { currency?: string; landing?: string }) {
    const updates: Record<string, unknown> = {};
    if (input.currency !== undefined) updates.currency = input.currency.trim();
    if (input.landing !== undefined) updates.landing = input.landing.trim();
    if (Object.keys(updates).length === 0) {
        throw new ServiceError(400, 'validation_failed', 'Provide currency or landing to update.');
    }

    const supabase = getAdminClient();
    const { data, error } = await (supabase.from('settings') as any)
        .upsert({ id: userId, ...updates }, { onConflict: 'id' })
        .select('id, currency, landing, is_onboarded')
        .single();
    if (error) throw new ServiceError(400, 'update_failed', 'Failed to update settings.', error.message);
    return { updated: true, settings: data };
}

// ── High-Level Advisory Snapshots (Direct DB, Zero Loopback) ─────────────────

export async function getFinancialOverview(
    userId: string,
    opts: {
        month?: string;
        as_of_date?: string;
        recent_items_limit?: number;
        include_archived?: boolean;
    } = {}
) {
    const monthArg = opts.month ? assertValidMonth(opts.month) : undefined;
    const asOfDate = opts.as_of_date ? assertValidDate(opts.as_of_date, 'as_of_date') : undefined;
    const contextMonth = monthArg || (asOfDate ? asOfDate.slice(0, 7) : getCurrentMonth());

    if (asOfDate && asOfDate.slice(0, 7) !== contextMonth) {
        throw new ServiceError(400, 'invalid_parameter', 'as_of_date must be in the same month as month.');
    }

    const recentLimit = Math.min(200, Math.max(1, opts.recent_items_limit ?? 25));

    const [settings, accounts, groups, budgetRows, txResult, transferResult, note] = await Promise.all([
        getSettings(userId),
        listAccounts(userId, { include_balance: true, as_of_date: asOfDate }),
        listGroups(userId, {
            include_category_count: true,
            include_budget_totals: true,
            month: contextMonth,
            include_archived: opts.include_archived,
        }),
        getBudgetLeft(userId, {
            month: contextMonth,
            as_of_date: asOfDate,
            include_zero: true,
            include_archived: opts.include_archived,
        }),
        listTransactions(userId, { month: contextMonth, limit: 1000, sort: 'date', order: 'desc' }),
        listTransfers(userId, { month: contextMonth, limit: 1000 }),
        getMonthNote(userId, contextMonth),
    ]);

    const transactions = txResult.transactions;
    const transfers = transferResult.transfers;
    const netWorth = sumNumbers(accounts.map((a) => Number(a.balance || 0)));

    const totals = {
        assigned: sumNumbers(budgetRows.map((r) => r.assigned)),
        spent: sumNumbers(budgetRows.map((r) => r.spent)),
        rollover: sumNumbers(budgetRows.map((r) => r.rollover)),
        budget_left: sumNumbers(budgetRows.map((r) => r.budget_left)),
    };

    const paymentTotal = sumNumbers(
        transactions.filter((t) => t.type === 'payment').map((t) => Math.abs(Number(t.amount || 0)))
    );
    const incomeTotal = sumNumbers(
        transactions.filter((t) => t.type === 'income').map((t) => Number(t.amount || 0))
    );
    const startingTotal = sumNumbers(
        transactions.filter((t) => t.type === 'starting').map((t) => Number(t.amount || 0))
    );
    const netTransactionCashflow = sumNumbers(transactions.map((t) => Number(t.amount || 0)));
    const transferVolume = sumNumbers(transfers.map((t) => Math.abs(Number(t.amount || 0))));

    const overspentCategories = budgetRows
        .filter((r) => r.budget_left < 0)
        .sort((a, b) => a.budget_left - b.budget_left)
        .slice(0, 20);

    const topSpendingCategories = budgetRows
        .slice()
        .sort((a, b) => b.spent - a.spent)
        .slice(0, 20);

    const needsReviewCount = transactions.filter((t) => t.needs_review === true).length;

    return {
        generated_at: new Date().toISOString(),
        currency: (settings as any)?.currency || 'GBP',
        month: contextMonth,
        as_of_date: asOfDate || null,
        month_note: note.reminder,
        summary: {
            net_worth: netWorth,
            account_count: accounts.length,
            category_count: budgetRows.length,
            group_count: groups.length,
            totals,
            cashflow: {
                income_total: incomeTotal,
                starting_total: startingTotal,
                payment_total: paymentTotal,
                net_transaction_cashflow: netTransactionCashflow,
                transfer_volume: transferVolume,
            },
            overspent_category_count: overspentCategories.length,
            needs_review_count: needsReviewCount,
        },
        accounts,
        highlights: {
            overspent_categories: overspentCategories,
            top_spending_categories: topSpendingCategories,
            groups,
        },
        recent: {
            transactions: transactions.slice(0, recentLimit),
            transfers: transfers.slice(0, recentLimit),
        },
    };
}

export async function getFullContext(
    userId: string,
    opts: {
        month?: string;
        start_date?: string;
        end_date?: string;
        as_of_date?: string;
        include_accounts?: boolean;
        include_categories?: boolean;
        include_groups?: boolean;
        include_assignments?: boolean;
        include_transactions?: boolean;
        include_transfers?: boolean;
        include_budget_left?: boolean;
        include_archived?: boolean;
        max_rows_per_endpoint?: number;
    } = {}
) {
    const monthArg = opts.month ? assertValidMonth(opts.month) : undefined;
    const startDate = opts.start_date ? assertValidDate(opts.start_date, 'start_date') : undefined;
    const endDate = opts.end_date ? assertValidDate(opts.end_date, 'end_date') : undefined;
    const asOfDate = opts.as_of_date ? assertValidDate(opts.as_of_date, 'as_of_date') : undefined;

    if (monthArg && (startDate || endDate)) {
        throw new ServiceError(400, 'invalid_parameter', 'Use either month or start_date/end_date, not both.');
    }
    if (startDate && endDate && startDate > endDate) {
        throw new ServiceError(400, 'invalid_parameter', 'start_date cannot be after end_date.');
    }

    const contextMonth =
        monthArg ||
        (asOfDate ? asOfDate.slice(0, 7) : undefined) ||
        (startDate ? startDate.slice(0, 7) : undefined) ||
        getCurrentMonth();

    const maxRows = Math.min(1000, Math.max(50, opts.max_rows_per_endpoint ?? 500));

    const [settings, accounts, categories, groups, assignments, txRes, transferRes, budgetLeft] = await Promise.all([
        getSettings(userId),
        opts.include_accounts !== false ? listAccounts(userId, { include_balance: true, as_of_date: asOfDate }) : Promise.resolve([]),
        opts.include_categories !== false
            ? listCategories(userId, { include_archived: opts.include_archived })
            : Promise.resolve([]),
        opts.include_groups !== false
            ? listGroups(userId, {
                include_category_count: true,
                include_budget_totals: true,
                month: contextMonth,
                include_archived: opts.include_archived,
            })
            : Promise.resolve([]),
        opts.include_assignments !== false
            ? listAssignments(userId, monthArg ? { month: monthArg } : { from_month: startDate?.slice(0, 7), to_month: endDate?.slice(0, 7) })
            : Promise.resolve([]),
        opts.include_transactions !== false
            ? listTransactions(userId, monthArg ? { month: monthArg, limit: maxRows } : { start_date: startDate, end_date: endDate, limit: maxRows })
            : Promise.resolve({ transactions: [], total: 0 }),
        opts.include_transfers !== false
            ? listTransfers(userId, monthArg ? { month: monthArg, limit: maxRows } : { start_date: startDate, end_date: endDate, limit: maxRows })
            : Promise.resolve({ transfers: [], total: 0 }),
        opts.include_budget_left !== false
            ? getBudgetLeft(userId, {
                month: contextMonth,
                as_of_date: asOfDate,
                include_zero: true,
                include_archived: opts.include_archived,
            })
            : Promise.resolve([]),
    ]);

    return {
        generated_at: new Date().toISOString(),
        currency: (settings as any)?.currency || 'GBP',
        query: {
            month: monthArg || null,
            start_date: startDate || null,
            end_date: endDate || null,
            as_of_date: asOfDate || null,
            context_month: contextMonth,
        },
        overview: {
            net_worth: sumNumbers(accounts.map((a) => Number(a.balance || 0))),
            budget_left_total: sumNumbers(budgetLeft.map((r) => r.budget_left)),
            spending_total: sumNumbers(
                txRes.transactions.filter((t) => t.type === 'payment').map((t) => Math.abs(Number(t.amount || 0)))
            ),
            income_total: sumNumbers(
                txRes.transactions.filter((t) => t.type === 'income').map((t) => Number(t.amount || 0))
            ),
        },
        counts: {
            accounts: accounts.length,
            categories: categories.length,
            groups: groups.length,
            assignments: assignments.length,
            transactions: txRes.transactions.length,
            transfers: transferRes.transfers.length,
            budget_left: budgetLeft.length,
        },
        datasets: {
            accounts,
            categories,
            groups,
            assignments,
            transactions: txRes.transactions,
            transfers: transferRes.transfers,
            budget_left: budgetLeft,
        },
    };
}
