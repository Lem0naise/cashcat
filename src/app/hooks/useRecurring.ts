'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createClient } from '@/app/utils/supabase';
import { getCachedUserId, useAuthUserId } from './useAuthUserId';
import type { RecurringFrequency, RecurringTransaction } from '@/types/supabase';

export type RecurringWithDetails = RecurringTransaction & {
    account?: { id: string; name: string; type: string } | null;
    category?: { id: string; name: string; group: string; is_archived?: boolean } | null;
};

export function advanceRecurringDateClient(dateStr: string, frequency: RecurringFrequency): string | null {
    if (frequency === 'once') return null;
    const [year, month, day] = dateStr.split('-').map(Number);

    if (frequency === 'daily') {
        return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
    }
    if (frequency === 'weekly') {
        return new Date(Date.UTC(year, month - 1, day + 7)).toISOString().slice(0, 10);
    }
    if (frequency === 'biweekly') {
        return new Date(Date.UTC(year, month - 1, day + 14)).toISOString().slice(0, 10);
    }

    const monthsToAdd = frequency === 'monthly' ? 1 : frequency === 'quarterly' ? 3 : 12;
    const totalMonths = year * 12 + (month - 1) + monthsToAdd;
    const nextYear = Math.floor(totalMonths / 12);
    const nextMonthIdx = totalMonths % 12;
    const lastDay = new Date(Date.UTC(nextYear, nextMonthIdx + 1, 0)).getUTCDate();
    const clampedDay = Math.min(day, lastDay);

    return `${nextYear}-${String(nextMonthIdx + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export function useRecurringTransactions() {
    const userId = useAuthUserId();
    return useQuery<RecurringWithDetails[]>({
        queryKey: ['recurring_transactions', userId],
        enabled: !!userId,
        staleTime: 60 * 1000,
        queryFn: async () => {
            const supabase = createClient();
            const { data, error } = await (supabase.from('recurring_transactions') as any)
                .select('*, account:accounts(id,name,type), category:categories(id,name,group,is_archived)')
                .order('next_date', { ascending: true });

            if (error) {
                // Gracefully degrade if migration hasn't been applied in Supabase yet
                if (error.message?.toLowerCase().includes('recurring_transactions')) {
                    return [];
                }
                throw error;
            }
            return (data || []) as RecurringWithDetails[];
        },
    });
}

export interface CreateRecurringPayload {
    vendor: string;
    amount: number;
    type: 'payment' | 'income';
    category_id: string | null;
    account_id: string | null;
    frequency: RecurringFrequency;
    next_date: string;
    end_date?: string | null;
    description?: string | null;
    auto_post?: boolean;
}

export function useCreateRecurring() {
    const userId = useAuthUserId();
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async (payload: CreateRecurringPayload) => {
            const supabase = createClient();
            const uid = userId || getCachedUserId();
            if (!uid) throw new Error('Not authenticated');

            const normalizedAmount =
                payload.type === 'income' ? Math.abs(payload.amount) : -Math.abs(payload.amount);

            const { data, error } = await (supabase.from('recurring_transactions') as any)
                .insert({
                    user_id: uid,
                    vendor: payload.vendor.trim(),
                    amount: normalizedAmount,
                    type: payload.type,
                    category_id: payload.type === 'payment' ? payload.category_id : null,
                    account_id: payload.account_id,
                    frequency: payload.frequency,
                    next_date: payload.next_date,
                    end_date: payload.end_date || null,
                    description: payload.description?.trim() || null,
                    auto_post: payload.auto_post ?? false,
                    is_active: true,
                })
                .select('*, account:accounts(id,name,type), category:categories(id,name,group,is_archived)')
                .single();

            if (error) throw error;
            return data as RecurringWithDetails;
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['recurring_transactions'] });
        },
    });
}

export function useUpdateRecurring() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async ({
            id,
            updates,
        }: {
            id: string;
            updates: Partial<Omit<RecurringTransaction, 'id' | 'user_id' | 'created_at'>>;
        }) => {
            const supabase = createClient();
            const { data, error } = await (supabase.from('recurring_transactions') as any)
                .update(updates)
                .eq('id', id)
                .select('*')
                .single();
            if (error) throw error;
            return data;
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['recurring_transactions'] });
        },
    });
}

export function useDeleteRecurring() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async (id: string) => {
            const supabase = createClient();
            const { error } = await (supabase.from('recurring_transactions') as any)
                .delete()
                .eq('id', id);
            if (error) throw error;
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['recurring_transactions'] });
        },
    });
}

export function usePostRecurringOccurrences() {
    const userId = useAuthUserId();
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: async (schedules: RecurringWithDetails[]) => {
            const supabase = createClient();
            const uid = userId || getCachedUserId();
            if (!uid) throw new Error('Not authenticated');

            const today = new Date().toISOString().slice(0, 10);
            let postedCount = 0;

            for (const schedule of schedules) {
                let cursor = schedule.next_date;
                let lastPosted: string | null = schedule.last_posted_date;
                let active = true;
                let safety = 0;

                while (cursor <= today && safety < 24) {
                    if (schedule.end_date && cursor > schedule.end_date) {
                        active = false;
                        break;
                    }

                    const txPayload: Record<string, unknown> = {
                        user_id: uid,
                        vendor: schedule.vendor,
                        amount: schedule.amount,
                        date: cursor,
                        type: schedule.type,
                        category_id: schedule.category_id,
                        account_id: schedule.account_id,
                        description: schedule.description || `Scheduled (${schedule.frequency})`,
                        source: 'recurring',
                        needs_review: false,
                        recurring_id: schedule.id,
                        created_at: new Date().toISOString(),
                    };

                    const { error: txErr } = await (supabase.from('transactions') as any).insert(txPayload);
                    if (txErr) {
                        // Graceful fallback if optional columns aren't migrated yet
                        if (
                            txErr.message?.includes('source') ||
                            txErr.message?.includes('recurring_id') ||
                            txErr.message?.includes('needs_review')
                        ) {
                            delete txPayload.source;
                            delete txPayload.needs_review;
                            delete txPayload.recurring_id;
                            const retry = await (supabase.from('transactions') as any).insert(txPayload);
                            if (retry.error) throw retry.error;
                        } else {
                            throw txErr;
                        }
                    }

                    postedCount += 1;
                    lastPosted = cursor;
                    safety += 1;

                    const next = advanceRecurringDateClient(cursor, schedule.frequency);
                    if (!next || (schedule.end_date && next > schedule.end_date)) {
                        active = false;
                        break;
                    }
                    cursor = next;
                }

                // If user manually clicks "Post Now" on an upcoming (not-yet-due) schedule, post its single next_date
                if (safety === 0) {
                    const txPayload: Record<string, unknown> = {
                        user_id: uid,
                        vendor: schedule.vendor,
                        amount: schedule.amount,
                        date: schedule.next_date,
                        type: schedule.type,
                        category_id: schedule.category_id,
                        account_id: schedule.account_id,
                        description: schedule.description || `Scheduled (${schedule.frequency})`,
                        source: 'recurring',
                        needs_review: false,
                        recurring_id: schedule.id,
                        created_at: new Date().toISOString(),
                    };
                    const { error: txErr } = await (supabase.from('transactions') as any).insert(txPayload);
                    if (txErr) throw txErr;
                    postedCount += 1;
                    lastPosted = schedule.next_date;
                    const next = advanceRecurringDateClient(schedule.next_date, schedule.frequency);
                    if (!next || (schedule.end_date && next > schedule.end_date)) {
                        active = false;
                    } else {
                        cursor = next;
                    }
                }

                await (supabase.from('recurring_transactions') as any)
                    .update({
                        next_date: cursor,
                        last_posted_date: lastPosted,
                        is_active: active,
                    })
                    .eq('id', schedule.id);
            }

            return { postedCount };
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['recurring_transactions'] });
            queryClient.invalidateQueries({ queryKey: ['transactions'] });
        },
    });
}
