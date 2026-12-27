export type RolloverAssignment = {
    category_id: string;
    month: string;
    assigned: number | null;
};

export type RolloverPayment = {
    category_id: string | null;
    date: string;
    amount: number;
    type: string;
};

export function getMonthBounds(month: string): { startDate: string; endDate: string } {
    const [yearStr, monthStr] = month.split('-');
    const year = Number(yearStr);
    const monthNumber = Number(monthStr);
    const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
    return {
        startDate: `${yearStr}-${monthStr}-01`,
        endDate: `${yearStr}-${monthStr}-${String(lastDay).padStart(2, '0')}`,
    };
}

export function monthAfter(month: string): string {
    const [year, monthNumber] = month.split('-').map(Number);
    if (monthNumber >= 12) return `${year + 1}-01`;
    return `${year}-${String(monthNumber + 1).padStart(2, '0')}`;
}

export function archiveCutoffMonth(archivedAt?: string | null): string | null {
    if (!archivedAt) return null;
    const date = new Date(archivedAt);
    if (Number.isNaN(date.getTime())) return null;
    return date.toISOString().slice(0, 7);
}

/**
 * Calculates the balance carried into `targetMonth`.
 * Archived categories include activity through the archive month inclusive and
 * never include later months.
 */
export function calculateRolloverForCategory(
    categoryId: string,
    targetMonth: string,
    allAssignments: RolloverAssignment[],
    allPayments: RolloverPayment[],
    archiveMonth?: string | null
): number {
    if (!categoryId) return 0;

    const categoryAssignments = allAssignments.filter((a) => a.category_id === categoryId);
    const earliestAssignmentMonth = categoryAssignments.length > 0
        ? categoryAssignments.reduce(
            (earliest, a) => (a.month < earliest ? a.month : earliest),
            categoryAssignments[0].month
        )
        : null;

    const effectiveTargetMonth = archiveMonth && targetMonth > archiveMonth
        ? monthAfter(archiveMonth)
        : targetMonth;

    if (!earliestAssignmentMonth || earliestAssignmentMonth >= effectiveTargetMonth) return 0;

    const [startYear, startMonth] = earliestAssignmentMonth.split('-').map(Number);
    let year = startYear;
    let month = startMonth;
    let rollover = 0;

    while (true) {
        const monthStr = `${year}-${String(month).padStart(2, '0')}`;
        if (monthStr >= effectiveTargetMonth) break;

        const assignment = allAssignments.find((a) => a.category_id === categoryId && a.month === monthStr);
        const assigned = Number(assignment?.assigned || 0);

        const { startDate, endDate } = getMonthBounds(monthStr);
        const monthSpent = allPayments
            .filter(
                (t) =>
                    t.category_id === categoryId &&
                    t.type === 'payment' &&
                    t.date >= startDate &&
                    t.date <= endDate
            )
            .reduce((sum, t) => sum + Math.abs(Number(t.amount || 0)), 0);

        rollover = rollover + assigned - monthSpent;

        month += 1;
        if (month > 12) {
            month = 1;
            year += 1;
        }
    }

    return Math.round(rollover * 100) / 100;
}
