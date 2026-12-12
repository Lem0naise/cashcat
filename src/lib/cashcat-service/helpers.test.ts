import { describe, expect, it } from 'vitest';
import {
    calculateRolloverForCategory,
    getMonthBounds,
    idempotencyUuid,
    matchByName,
    ServiceError,
    UUID_REGEX,
} from '@/lib/cashcat-service/helpers';

describe('cashcat-service helpers', () => {
    it('computes accurate month bounds including leap years', () => {
        expect(getMonthBounds('2024-02')).toEqual({ startDate: '2024-02-01', endDate: '2024-02-29' });
        expect(getMonthBounds('2026-02')).toEqual({ startDate: '2026-02-01', endDate: '2026-02-28' });
        expect(getMonthBounds('2026-04')).toEqual({ startDate: '2026-04-01', endDate: '2026-04-30' });
        expect(getMonthBounds('2026-12')).toEqual({ startDate: '2026-12-01', endDate: '2026-12-31' });
    });

    it('matches entity names case-insensitively with exact priority and ambiguity errors', () => {
        const categories = [
            { id: '1', name: 'Groceries' },
            { id: '2', name: 'Dining Out' },
            { id: '3', name: 'Dining Work' },
        ];

        expect(matchByName(categories, 'groceries', 'category').id).toBe('1');
        expect(matchByName(categories, 'groc', 'category').id).toBe('1');
        expect(() => matchByName(categories, 'Dining', 'category')).toThrow(ServiceError);
        expect(() => matchByName(categories, 'Nonexistent', 'category')).toThrow(ServiceError);
    });

    it('calculates multi-month rollovers accurately', () => {
        const assignments = [
            { category_id: 'cat-1', month: '2026-01', assigned: 200 },
            { category_id: 'cat-1', month: '2026-02', assigned: 150 },
        ];
        const payments = [
            { category_id: 'cat-1', date: '2026-01-10', amount: -120, type: 'payment' },
            { category_id: 'cat-1', date: '2026-02-14', amount: -175.5, type: 'payment' },
        ];

        // Jan: +200 - 120 = +80 rollover into Feb
        expect(calculateRolloverForCategory('cat-1', '2026-02', assignments, payments)).toBe(80);
        // Feb: 80 + 150 - 175.5 = +54.5 rollover into Mar
        expect(calculateRolloverForCategory('cat-1', '2026-03', assignments, payments)).toBe(54.5);
    });

    it('generates deterministic valid UUIDv4 idempotency IDs', () => {
        const a = idempotencyUuid('user-1', 'transactions:post', 'receipt-123');
        const b = idempotencyUuid('user-1', 'transactions:post', 'receipt-123');
        const c = idempotencyUuid('user-1', 'transactions:post', 'receipt-456');

        expect(a).toBe(b);
        expect(a).not.toBe(c);
        expect(UUID_REGEX.test(a)).toBe(true);
    });
});
