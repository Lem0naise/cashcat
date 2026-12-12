import { expect, it } from 'vitest';
import { matchingPayments, reviewBatch } from './review';

const payment = { id: 'a', vendor: 'Starbucks', type: 'payment', needs_review: true };
it('limits vendor corrections to pending, non-split payments', () => {
    expect(matchingPayments(payment, [
        payment, { ...payment, id: 'b', vendor: ' STARBUCKS ' },
        { ...payment, id: 'c', needs_review: false }, { ...payment, id: 'd', type: 'income' },
        { ...payment, id: 'e', split_group_id: 'receipt' }, { ...payment, id: 'f', vendor: 'Starbucks Rewards' },
    ])).toEqual(['b']);
});
it('uses vendor identity and never batches anonymous or split purchases', () => {
    const other = { ...payment, id: 'b', vendor_id: '1' };
    expect(matchingPayments({ ...payment, vendor_id: '1', vendor: 'Coffee' }, [other])).toEqual(['b']);
    expect(matchingPayments({ ...payment, vendor_id: '2' }, [other])).toEqual([]);
    expect(matchingPayments({ ...payment, split_group_id: 'x' }, [other])).toEqual([]);
    expect(matchingPayments({ ...payment, vendor: '' }, [{ ...payment, id: 'b', vendor: '' }])).toEqual([]);
});

it('groups a full vendor history even when the suggested category is already correct', () => {
    const rows = Array.from({ length: 200 }, (_, i) => ({
        ...payment, id: String(i), vendor_id: 'store', vendor: "Sainsbury's",
        category_id: i % 2 ? null : 'groceries',
    }));
    const { categoryId, matches } = reviewBatch(rows);
    expect(categoryId).toBe("groceries");
    expect(reviewBatch(rows, "food").matches).toEqual(matches);
    expect(reviewBatch(rows.slice(1)).matches).toEqual([]);
    const done = new Set([rows[0].id, ...matches]);
    expect(rows.filter(row => !done.has(row.id))).toEqual([]);
});
