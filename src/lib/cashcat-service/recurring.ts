import { getAdminClient } from '@/lib/auth-api';
import type { RecurringFrequency } from '@/types/supabase';
import { suggestCategoryForVendor } from './categories';
import {
    assertValidDate,
    getTodayDate,
    idempotencyUuid,
    resolveAccount,
    resolveCategory,
    roundCurrency,
    ServiceError,
} from './helpers';

export const RECURRING_FREQUENCIES: readonly RecurringFrequency[] = [
    'daily',
    'weekly',
    'biweekly',
    'monthly',
    'quarterly',
    'yearly',
    'once',
] as const;

/**
 * Pure UTC date-only arithmetic to advance a scheduled date to its next occurrence.
 * Handles end-of-month clamping (e.g. Jan 31 + 1 month -> Feb 28/29).
 */
export function advanceRecurringDate(dateStr: string, frequency: RecurringFrequency): string | null {
    assertValidDate(dateStr, 'next_date');
    if (frequency === 'once') return null;

    const [year, month, day] = dateStr.split('-').map(Number);

    if (frequency === 'daily') {
        const d = new Date(Date.UTC(year, month - 1, day + 1));
        return d.toISOString().slice(0, 10);
    }
    if (frequency === 'weekly') {
        const d = new Date(Date.UTC(year, month - 1, day + 7));
        return d.toISOString().slice(0, 10);
    }
    if (frequency === 'biweekly') {
        const d = new Date(Date.UTC(year, month - 1, day + 14));
        return d.toISOString().slice(0, 10);
    }

    const monthsToAdd = frequency === 'monthly' ? 1 : frequency === 'quarterly' ? 3 : 12;
    const totalMonths = (year * 12 + (month - 1)) + monthsToAdd;
    const nextYear = Math.floor(totalMonths / 12);
    const nextMonthIdx = totalMonths % 12; // 0..11
    const lastDayOfTargetMonth = new Date(Date.UTC(nextYear, nextMonthIdx + 1, 0)).getUTCDate();
    const clampedDay = Math.min(day, lastDayOfTargetMonth);

    return `${nextYear}-${String(nextMonthIdx + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

function normalizeRecurringAmount(amount: number, type: 'payment' | 'income'): number {
    const rounded = roundCurrency(amount);
    return type === 'income' ? Math.abs(rounded) : -Math.abs(rounded);
}

export interface ListRecurringOptions {
    is_active?: boolean;
    only_due?: boolean;
    as_of_date?: string;
    frequency?: RecurringFrequency;
}

export async function listRecurringTransactions(userId: string, opts: ListRecurringOptions = {}) {
    const asOfDate = opts.as_of_date ? assertValidDate(opts.as_of_date, 'as_of_date') : getTodayDate();
    const supabase = getAdminClient();

    let query = supabase
        .from('recurring_transactions')
        .select('*, account:accounts(id,name,type), category:categories(id,name,group,is_archived)')
        .eq('user_id', userId)
        .order('next_date', { ascending: true });

    if (opts.is_active !== undefined) query = query.eq('is_active', opts.is_active);
    if (opts.frequency) query = query.eq('frequency', opts.frequency);
    if (opts.only_due) {
        query = query.eq('is_active', true).lte('next_date', asOfDate);
    }

    const { data, error } = await query;
    if (error) {
        throw new ServiceError(500, 'query_failed', 'Failed to fetch recurring transactions', error.message);
    }

    return ((data || []) as Record<string, any>[]).map((row) => ({
        ...row,
        is_due: row.is_active === true && String(row.next_date) <= asOfDate,
    }));
}

export interface CreateRecurringInput {
    vendor: string;
    amount: number;
    frequency: RecurringFrequency;
    next_date: string;
    end_date?: string | null;
    type?: 'payment' | 'income';
    description?: string | null;
    category_id?: string | null;
    category_name?: string | null;
    account_id?: string | null;
    account_name?: string | null;
    auto_post?: boolean;
    dry_run?: boolean;
}

export async function createRecurringTransaction(userId: string, input: CreateRecurringInput) {
    const vendor = input.vendor?.trim();
    if (!vendor) throw new ServiceError(400, 'validation_failed', 'vendor is required.');
    if (!Number.isFinite(input.amount) || input.amount === 0) {
        throw new ServiceError(400, 'validation_failed', 'amount must be a non-zero finite number.');
    }
    if (!RECURRING_FREQUENCIES.includes(input.frequency)) {
        throw new ServiceError(400, 'validation_failed', `Invalid frequency. Allowed: ${RECURRING_FREQUENCIES.join(', ')}`);
    }

    const nextDate = assertValidDate(input.next_date, 'next_date');
    const endDate = input.end_date ? assertValidDate(input.end_date, 'end_date') : null;
    if (endDate && endDate < nextDate) {
        throw new ServiceError(400, 'validation_failed', 'end_date cannot be before next_date.');
    }

    const type: 'payment' | 'income' = input.type === 'income' ? 'income' : 'payment';
    const amount = normalizeRecurringAmount(input.amount, type);

    const account = await resolveAccount(userId, {
        account_id: input.account_id,
        account_name: input.account_name,
        fallbackToDefault: true,
    });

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
        }
    }

    const payload = {
        user_id: userId,
        vendor,
        description: input.description?.trim() || null,
        amount,
        type,
        category_id: resolvedCategory?.id ?? null,
        account_id: account.id,
        frequency: input.frequency,
        next_date: nextDate,
        end_date: endDate,
        auto_post: input.auto_post ?? false,
        is_active: true,
    };

    if (input.dry_run) {
        return {
            dry_run: true,
            resolved_account: { id: account.id, name: account.name },
            resolved_category: resolvedCategory,
            recurring: payload,
        };
    }

    const supabase = getAdminClient();
    const { data, error } = await (supabase.from('recurring_transactions') as any)
        .insert(payload)
        .select('*, account:accounts(id,name,type), category:categories(id,name,group,is_archived)')
        .single();

    if (error || !data) {
        throw new ServiceError(400, 'insert_failed', 'Failed to create recurring transaction.', error?.message);
    }

    return {
        created: true,
        resolved_account: { id: account.id, name: account.name },
        resolved_category: resolvedCategory,
        recurring: data,
    };
}

export interface UpdateRecurringInput {
    id: string;
    vendor?: string;
    amount?: number;
    type?: 'payment' | 'income';
    description?: string | null;
    category_id?: string | null;
    category_name?: string | null;
    account_id?: string | null;
    account_name?: string | null;
    frequency?: RecurringFrequency;
    next_date?: string;
    end_date?: string | null;
    auto_post?: boolean;
    is_active?: boolean;
    skip_next?: boolean;
    dry_run?: boolean;
}

export async function updateRecurringTransaction(userId: string, input: UpdateRecurringInput) {
    if (!input.id) throw new ServiceError(400, 'validation_failed', 'Recurring transaction id is required.');

    const supabase = getAdminClient();
    const { data: existing, error: fetchErr } = await supabase
        .from('recurring_transactions')
        .select('*')
        .eq('id', input.id)
        .eq('user_id', userId)
        .maybeSingle();

    if (fetchErr || !existing) {
        throw new ServiceError(404, 'not_found', `Recurring transaction '${input.id}' not found.`);
    }

    const row = existing as any;
    const updates: Record<string, unknown> = {};
    const effectiveType: 'payment' | 'income' = (input.type || row.type) === 'income' ? 'income' : 'payment';
    const effectiveFreq: RecurringFrequency = input.frequency || row.frequency;

    if (input.vendor !== undefined) updates.vendor = input.vendor.trim();
    if (input.type !== undefined) updates.type = effectiveType;
    if (input.amount !== undefined) {
        if (!Number.isFinite(input.amount) || input.amount === 0) {
            throw new ServiceError(400, 'validation_failed', 'amount must be a non-zero finite number.');
        }
        updates.amount = normalizeRecurringAmount(input.amount, effectiveType);
    }
    if (input.description !== undefined) updates.description = input.description?.trim() || null;
    if (input.frequency !== undefined) {
        if (!RECURRING_FREQUENCIES.includes(input.frequency)) {
            throw new ServiceError(400, 'validation_failed', `Invalid frequency. Allowed: ${RECURRING_FREQUENCIES.join(', ')}`);
        }
        updates.frequency = input.frequency;
    }
    if (input.next_date !== undefined) updates.next_date = assertValidDate(input.next_date, 'next_date');
    if (input.end_date !== undefined) {
        updates.end_date = input.end_date ? assertValidDate(input.end_date, 'end_date') : null;
    }
    if (input.auto_post !== undefined) updates.auto_post = input.auto_post;
    if (input.is_active !== undefined) updates.is_active = input.is_active;

    if (input.category_id || input.category_name) {
        const cat = await resolveCategory(userId, {
            category_id: input.category_id,
            category_name: input.category_name,
        });
        updates.category_id = cat.id;
    } else if (input.category_id === null) {
        updates.category_id = null;
    } else if (input.is_active === true && row.category_id) {
        await resolveCategory(userId, { category_id: row.category_id });
    }

    if (input.account_id || input.account_name) {
        const acc = await resolveAccount(userId, {
            account_id: input.account_id,
            account_name: input.account_name,
        });
        updates.account_id = acc.id;
    }

    if (input.skip_next) {
        const currentNext = (updates.next_date as string) || String(row.next_date);
        const advanced = advanceRecurringDate(currentNext, effectiveFreq);
        const effEndDate = (updates.end_date !== undefined ? updates.end_date : row.end_date) as string | null;
        if (!advanced || (effEndDate && advanced > effEndDate)) {
            updates.is_active = false;
        } else {
            updates.next_date = advanced;
        }
    }

    if (Object.keys(updates).length === 0) {
        throw new ServiceError(400, 'validation_failed', 'No update fields provided.');
    }

    if (input.dry_run) {
        return { dry_run: true, id: input.id, updates };
    }

    const { data, error } = await (supabase.from('recurring_transactions') as any)
        .update(updates)
        .eq('id', input.id)
        .eq('user_id', userId)
        .select('*, account:accounts(id,name,type), category:categories(id,name,group,is_archived)')
        .single();

    if (error || !data) {
        throw new ServiceError(400, 'update_failed', 'Failed to update recurring transaction.', error?.message);
    }

    return { updated: true, recurring: data };
}

export async function deleteRecurringTransaction(userId: string, input: { id: string; dry_run?: boolean }) {
    if (!input.id) throw new ServiceError(400, 'validation_failed', 'Recurring transaction id is required.');

    const supabase = getAdminClient();
    const { data: existing, error: fetchErr } = await supabase
        .from('recurring_transactions')
        .select('*')
        .eq('id', input.id)
        .eq('user_id', userId)
        .maybeSingle();

    if (fetchErr || !existing) {
        throw new ServiceError(404, 'not_found', `Recurring transaction '${input.id}' not found.`);
    }

    if (input.dry_run) {
        return { dry_run: true, recurring: existing };
    }

    const { error } = await supabase
        .from('recurring_transactions')
        .delete()
        .eq('id', input.id)
        .eq('user_id', userId);

    if (error) {
        throw new ServiceError(400, 'delete_failed', 'Failed to delete recurring transaction.', error.message);
    }

    return { deleted: true, id: input.id, deleted_recurring: existing };
}

export interface ProcessDueRecurringInput {
    as_of_date?: string;
    ids?: string[];
    auto_post_only?: boolean;
    dry_run?: boolean;
}

export async function processDueRecurring(userId: string, input: ProcessDueRecurringInput = {}) {
    const asOfDate = input.as_of_date ? assertValidDate(input.as_of_date, 'as_of_date') : getTodayDate();
    const supabase = getAdminClient();

    let query = supabase
        .from('recurring_transactions')
        .select('*, category:categories(id,name,group,is_archived)')
        .eq('user_id', userId)
        .eq('is_active', true)
        .lte('next_date', asOfDate)
        .order('next_date', { ascending: true });

    if (input.ids && input.ids.length > 0) {
        query = query.in('id', input.ids);
    }
    if (input.auto_post_only) {
        query = query.eq('auto_post', true);
    }

    const { data, error } = await query;
    if (error) {
        throw new ServiceError(500, 'query_failed', 'Failed to fetch due recurring transactions', error.message);
    }

    const dueSchedules = (data || []) as Array<Record<string, any>>;
    const plannedTransactions: Array<Record<string, unknown>> = [];
    const scheduleUpdates: Array<{ id: string; next_date: string; last_posted_date: string; is_active: boolean }> = [];
    const archivedScheduleIds: string[] = [];

    // Cap per-schedule catch-up iterations to 24 occurrences so a misconfigured ancient date cannot flood the ledger
    const MAX_CATCHUP_PER_SCHEDULE = 24;

    for (const schedule of dueSchedules) {
        if (schedule.category?.is_archived) {
            archivedScheduleIds.push(schedule.id);
            continue;
        }
        let cursorDate = String(schedule.next_date);
        const endDate = schedule.end_date ? String(schedule.end_date) : null;
        let lastPosted: string | null = schedule.last_posted_date ? String(schedule.last_posted_date) : null;
        let active = true;
        let count = 0;

        while (cursorDate <= asOfDate && count < MAX_CATCHUP_PER_SCHEDULE) {
            if (endDate && cursorDate > endDate) {
                active = false;
                break;
            }

            const txId = idempotencyUuid(userId, 'recurring:post', `${schedule.id}:${cursorDate}`);
            plannedTransactions.push({
                id: txId,
                user_id: userId,
                account_id: schedule.account_id,
                category_id: schedule.category_id,
                amount: Number(schedule.amount),
                date: cursorDate,
                vendor: schedule.vendor,
                description: schedule.description || `Scheduled (${schedule.frequency})`,
                type: schedule.type,
                source: 'recurring',
                needs_review: false,
                recurring_id: schedule.id,
                created_at: new Date().toISOString(),
            });
            lastPosted = cursorDate;
            count += 1;

            const next = advanceRecurringDate(cursorDate, schedule.frequency as RecurringFrequency);
            if (!next || (endDate && next > endDate)) {
                active = false;
                break;
            }
            cursorDate = next;
        }

        if (lastPosted) {
            scheduleUpdates.push({
                id: schedule.id,
                next_date: cursorDate,
                last_posted_date: lastPosted,
                is_active: active,
            });
        }
    }

    if (input.dry_run) {
        return {
            dry_run: true,
            as_of_date: asOfDate,
            due_schedule_count: dueSchedules.length,
            archived_schedule_count: archivedScheduleIds.length,
            transactions_to_post: plannedTransactions,
        };
    }

    for (const id of archivedScheduleIds) {
        await (supabase.from('recurring_transactions') as any)
            .update({ is_active: false })
            .eq('id', id)
            .eq('user_id', userId);
    }

    const posted: any[] = [];
    for (const tx of plannedTransactions) {
        const { data: existingTx } = await supabase
            .from('transactions')
            .select('id')
            .eq('id', tx.id as string)
            .eq('user_id', userId)
            .maybeSingle();

        if (existingTx) continue;

        const { data: inserted, error: insertErr } = await (supabase.from('transactions') as any)
            .insert(tx)
            .select('*')
            .single();

        if (!insertErr && inserted) {
            posted.push(inserted);
        }
    }

    for (const upd of scheduleUpdates) {
        await (supabase.from('recurring_transactions') as any)
            .update({
                next_date: upd.next_date,
                last_posted_date: upd.last_posted_date,
                is_active: upd.is_active,
            })
            .eq('id', upd.id)
            .eq('user_id', userId);
    }

    return {
        processed: true,
        as_of_date: asOfDate,
        schedules_processed: scheduleUpdates.length + archivedScheduleIds.length,
        archived_schedules_paused: archivedScheduleIds.length,
        posted_count: posted.length,
        transactions: posted,
    };
}
