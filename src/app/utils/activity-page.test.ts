import { expect, it } from 'vitest';
import { activityPage } from './activity-page';

it('appends mixed activity in order across month boundaries and keeps totals stable', () => {
    const rows = Array.from({ length: 107 }, (_, i) => (i % 3 ? 'payment' : 'transfer') + i);
    const months = [
        { total: 100, dayGroups: [{ items: rows.slice(0, 40) }, { items: rows.slice(40, 70) }] },
        { total: 200, dayGroups: [{ items: rows.slice(70) }] },
    ];
    for (const limit of [50, 100, 150]) {
        const page = activityPage(months, limit);
        expect(page.flatMap(m => m.dayGroups.flatMap(d => d.items))).toEqual(rows.slice(0, limit));
        expect(page[0].total).toBe(100);
    }
    expect(activityPage([], 50)).toEqual([]);
});
