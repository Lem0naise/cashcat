import type { TransactionWithDetails } from '../hooks/useTransactions';

type ReviewRow = Pick<TransactionWithDetails, 'id' | 'type' | 'vendor' | 'vendor_id' | 'needs_review' | 'split_group_id'>;

export function matchingPayments(current: ReviewRow, rows: ReviewRow[]) {
    if (current.type !== 'payment' || current.split_group_id) return [];
    const name = current.vendor?.trim().toLowerCase();
    return rows.filter(row =>
        row.id !== current.id && row.needs_review && row.type === 'payment' && !row.split_group_id &&
        (current.vendor_id ? current.vendor_id === row.vendor_id :
            !row.vendor_id && name && name === row.vendor?.trim().toLowerCase())
    ).map(row => row.id);
}

export function reviewBatch(rows: (ReviewRow & { category_id?: string | null })[], selection?: string) {
    const current = rows[0];
    const categoryId = selection ?? current?.category_id;
    return {
        categoryId,
        matches: current && categoryId ? matchingPayments(current, rows) : [],
    };
}
