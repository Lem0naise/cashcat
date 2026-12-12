import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { createClient } from '@/app/utils/supabase';
import type { Database, TransferWithAccounts } from '@/types/supabase';
import { useAuthUserId, getCachedUserId } from './useAuthUserId';

// Fetch all transfers for a given user
const fetchTransfers = async (userId: string): Promise<TransferWithAccounts[]> => {
    const supabase = createClient();

    const rows: TransferWithAccounts[] = [];
    for (let offset = 0; ; offset += 1000) {
        const { data, error } = await supabase
            .from('transfers')
            .select(`
                *,
                from_account:accounts!transfers_from_account_id_fkey (
                    id,
                    name,
                    type
                ),
                to_account:accounts!transfers_to_account_id_fkey (
                    id,
                    name,
                    type
                )
            `)
            .eq('user_id', userId)
            .order('created_at', { ascending: false })
            .order('id', { ascending: false })
            .range(offset, offset + 999);
        if (error) throw error;
        rows.push(...(data ?? []) as unknown as TransferWithAccounts[]);
        if (!data || data.length < 1000) return rows;
    }
};

// Custom hook for fetching transfers
export const useTransfers = () => {
    const userId = useAuthUserId();
    return useQuery({
        queryKey: ['transfers', userId],
        queryFn: () => fetchTransfers(userId!),
        enabled: !!userId,
    });
};

// Create transfer mutation
export const useCreateTransfer = () => {
    const userId = useAuthUserId();
    const queryClient = useQueryClient();
    const supabase = createClient();

    return useMutation({
        mutationKey: ['createTransfer'],
        networkMode: 'offlineFirst',
        mutationFn: async (transferData: {
            from_account_id: string;
            to_account_id: string;
            amount: number;
            date: string;
            description?: string;
        }) => {
            const userId = getCachedUserId();
            if (!userId) throw new Error('Not authenticated');

            const { data, error } = await supabase
                .from('transfers')
                .insert({
                    ...transferData,
                    user_id: userId,
                })
                .select()
                .single();

            if (error) throw error;
            return data;
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['transfers', userId] });
        },
    });
};

// Update transfer mutation
export const useUpdateTransfer = () => {
    const userId = useAuthUserId();
    const queryClient = useQueryClient();
    const supabase = createClient();

    return useMutation({
        mutationKey: ['updateTransfer'],
        networkMode: 'offlineFirst',
        mutationFn: async ({ id, updates }: {
            id: string;
            updates: {
                from_account_id?: string;
                to_account_id?: string;
                amount?: number;
                date?: string;
                description?: string;
            };
        }) => {
            const { data, error } = await supabase
                .from('transfers')
                .update(updates)
                .eq('id', id)
                .select()
                .single();

            if (error) throw error;
            return data;
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['transfers', userId] });
        },
    });
};

// Delete transfer mutation
export const useDeleteTransfer = () => {
    const userId = useAuthUserId();
    const queryClient = useQueryClient();
    const supabase = createClient();

    return useMutation({
        mutationKey: ['deleteTransfer'],
        networkMode: 'offlineFirst',
        mutationFn: async (id: string) => {
            const { error } = await supabase
                .from('transfers')
                .delete()
                .eq('id', id);

            if (error) throw error;
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['transfers', userId] });
        },
    });
};
