// Apply one limit after sorting transactions, transfers and starting balances together.
// Keep each month's totals based on its full filtered history.
export function activityPage<T extends { dayGroups: { items: unknown[] }[] }>(months: T[], limit: number) {
    let remaining = limit;
    const visible: T[] = [];
    for (const month of months) {
        if (!remaining) break;
        const dayGroups = [];
        for (const day of month.dayGroups) {
            if (!remaining) break;
            const items = day.items.slice(0, remaining);
            remaining -= items.length;
            dayGroups.push({ ...day, items });
        }
        visible.push({ ...month, dayGroups });
    }
    return visible;
}
