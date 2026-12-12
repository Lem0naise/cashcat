import { expect, it } from 'vitest';
import { matchingPayments } from './review';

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
