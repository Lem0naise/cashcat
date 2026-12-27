import { describe, expect, it } from 'vitest';
import { archiveCutoffMonth, calculateRolloverForCategory, monthAfter } from '@/lib/rollover';
import { activeCategories, isCategoryArchived } from '@/lib/category-utils';

const assignments = [
    { category_id: 'cat-1', month: '2026-01', assigned: 200 },
    { category_id: 'cat-1', month: '2026-02', assigned: 150 },
    { category_id: 'cat-1', month: '2026-03', assigned: 100 },
    { category_id: 'cat-1', month: '2026-04', assigned: 999 },
];

const payments = [
    { category_id: 'cat-1', date: '2026-01-10', amount: -120, type: 'payment' },
    { category_id: 'cat-1', date: '2026-02-14', amount: -175.5, type: 'payment' },
    { category_id: 'cat-1', date: '2026-03-20', amount: -50, type: 'payment' },
    { category_id: 'cat-1', date: '2026-04-02', amount: -500, type: 'payment' },
];

describe('category rollover archiving', () => {
    it('freezes rollover at the end of the archive month inclusive', () => {
        expect(calculateRolloverForCategory('cat-1', '2026-02', assignments, payments, '2026-03')).toBe(80);
        expect(calculateRolloverForCategory('cat-1', '2026-03', assignments, payments, '2026-03')).toBe(54.5);
        // Includes March activity, then stops ignoring April's assignment and payment.
        expect(calculateRolloverForCategory('cat-1', '2026-04', assignments, payments, '2026-03')).toBe(104.5);
        expect(calculateRolloverForCategory('cat-1', '2026-05', assignments, payments, '2026-03')).toBe(104.5);
        expect(calculateRolloverForCategory('cat-1', '2027-01', assignments, payments, '2026-03')).toBe(104.5);
    });

    it('resumes normal rollover when the archive cutoff is removed', () => {
        expect(calculateRolloverForCategory('cat-1', '2026-05', assignments, payments)).toBe(603.5);
    });

    it('leaves active categories unchanged', () => {
        expect(calculateRolloverForCategory('cat-1', '2026-03', assignments, payments)).toBe(54.5);
        expect(calculateRolloverForCategory('cat-1', '2026-04', assignments, payments)).toBe(104.5);
    });

    it('derives the cutoff month in UTC and handles year boundaries', () => {
        expect(archiveCutoffMonth('2026-03-31T23:30:00.000Z')).toBe('2026-03');
        expect(archiveCutoffMonth(null)).toBeNull();
        expect(archiveCutoffMonth('not-a-date')).toBeNull();
        expect(monthAfter('2026-12')).toBe('2027-01');
        expect(monthAfter('2026-03')).toBe('2026-04');
    });
});

describe('category visibility helpers', () => {
    it('filters archived categories without mutating the source list', () => {
        const categories = [
            { id: 'a', is_archived: false },
            { id: 'b', is_archived: true },
            { id: 'c' },
        ];
        expect(activeCategories(categories).map((c) => c.id)).toEqual(['a', 'c']);
        expect(categories).toHaveLength(3);
        expect(isCategoryArchived(categories[1])).toBe(true);
        expect(isCategoryArchived(categories[0])).toBe(false);
    });
});
