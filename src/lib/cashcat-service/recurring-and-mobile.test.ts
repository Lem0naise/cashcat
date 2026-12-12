import { describe, expect, it } from 'vitest';
import { advanceRecurringDate } from '@/lib/cashcat-service/recurring';
import {
    normalizeFlexibleDate,
    parseBankNotification,
    parseFlexibleAmount,
} from '@/lib/cashcat-service/transactions';

describe('recurring date advancement', () => {
    it('advances daily, weekly, biweekly, quarterly, yearly, and once schedules', () => {
        expect(advanceRecurringDate('2026-12-31', 'daily')).toBe('2027-01-01');
        expect(advanceRecurringDate('2026-12-01', 'weekly')).toBe('2026-12-08');
        expect(advanceRecurringDate('2026-12-01', 'biweekly')).toBe('2026-12-15');
        expect(advanceRecurringDate('2026-01-15', 'quarterly')).toBe('2026-04-15');
        expect(advanceRecurringDate('2026-05-01', 'yearly')).toBe('2027-05-01');
        expect(advanceRecurringDate('2026-05-01', 'once')).toBeNull();
    });

    it('clamps end-of-month monthly & yearly dates safely across leap and non-leap years', () => {
        expect(advanceRecurringDate('2026-01-31', 'monthly')).toBe('2026-02-28');
        expect(advanceRecurringDate('2024-01-31', 'monthly')).toBe('2024-02-29');
        expect(advanceRecurringDate('2024-02-29', 'yearly')).toBe('2025-02-28');
    });
});

describe('mobile automation parsers (Apple Pay & Android bank notifications)', () => {
    it('parses flexible currency amounts and ISO timestamps', () => {
        expect(parseFlexibleAmount('£4.50')).toBe(4.5);
        expect(parseFlexibleAmount('-$12.99')).toBe(-12.99);
        expect(parseFlexibleAmount('GBP 1,245.50')).toBe(1245.5);
        expect(parseFlexibleAmount(19.99)).toBe(19.99);
        expect(parseFlexibleAmount('not a number')).toBeNull();

        expect(normalizeFlexibleDate('2026-12-12T14:30:00Z')).toBe('2026-12-12');
        expect(normalizeFlexibleDate('2026-12-01')).toBe('2026-12-01');
    });

    it('parses Monzo, Starling, Chase, and incoming transfer notifications', () => {
        expect(parseBankNotification('You spent £12.50 at Tesco Express', 'Monzo')).toMatchObject({
            amount: 12.5,
            vendor: 'Tesco Express',
            type: 'payment',
        });

        expect(parseBankNotification('You paid £8.90 to Pret A Manger using your card', 'Starling Bank')).toMatchObject({
            amount: 8.9,
            vendor: 'Pret A Manger',
            type: 'payment',
        });

        expect(parseBankNotification('You received £250.00 from Alex Smith', 'Monzo')).toMatchObject({
            amount: 250,
            vendor: 'Alex Smith',
            type: 'income',
        });

        expect(parseBankNotification('£4.20', 'Costa Coffee')).toMatchObject({
            amount: 4.2,
            vendor: 'Costa Coffee',
            type: 'payment',
        });

        expect(parseBankNotification('Your new debit card is on the way!', 'Monzo')).toBeNull();
    });
});
