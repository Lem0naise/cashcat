/**
 * Duplicate Detection Utility
 *
 * Detects potential duplicate transactions when importing CSV / bank statement data.
 * Uses a combination of account, exact amount, date tolerance (handling settlement-date
 * drift of ±1 to ±3 days), and normalized vendor similarity.
 */

import type { MappedTransaction } from './import-formats';

export type ExistingTransaction = {
    id: string;
    date: string;
    amount: number;
    vendor: string;
    description: string | null;
    account_id: string | null;
};

export type DuplicateResult = {
    /** The imported transaction */
    imported: MappedTransaction;
    /** Whether this is a high-confidence duplicate (safe to auto-skip) */
    isDuplicate: boolean;
    /** Whether this is a medium-confidence match worth surfacing for review */
    isPossibleDuplicate: boolean;
    /** Confidence score from 0 to 1 */
    confidence: number;
    /** Absolute date difference in days between imported and matched transaction */
    dayDiff?: number;
    /** The matching existing transaction, if found */
    matchedTransaction?: ExistingTransaction;
    /** Reason for the duplicate detection */
    reason?: string;
};

/**
 * Normalize a vendor name for comparison.
 * Strips apostrophes/punctuation, common bank prefixes, reference numbers, and extra spaces.
 */
export function normalizeVendor(vendor: string): string {
    return vendor
        .toLowerCase()
        .trim()
        // Strip apostrophes and smart quotes before tokenization (McDonald's -> mcdonalds, Sainsbury's -> sainsburys)
        .replace(/['’`]/g, '')
        // Remove common UK/US bank prefixes
        .replace(
            /^(card payment to|payment to|direct debit to|standing order to|faster payment to|faster payment from|transfer to|transfer from|contactless |apple pay |google pay |pos transaction |pos |card |visa |mastercard |debit )/i,
            ''
        )
        // Remove reference numbers and dates in the string
        .replace(/\s+on\s+\d{2}\/\d{2}\/\d{4}.*$/i, '')
        .replace(/\s+ref[:\s].*$/i, '')
        // Remove trailing reference codes (common in UK banks)
        .replace(/\s+[a-z0-9]{6,}$/i, (m) => (/\d/.test(m) ? '' : m))
        // Normalize remaining punctuation to spaces
        .replace(/[^a-z0-9\s]/g, ' ')
        // Collapse whitespace
        .replace(/\s+/g, ' ')
        .trim();
}

function bigramSimilarity(a: string, b: string): number {
    if (a === b) return 1;
    if (!a || !b) return 0;

    if (a.includes(b) || b.includes(a)) {
        const shorter = Math.min(a.length, b.length);
        const longer = Math.max(a.length, b.length);
        if (shorter >= 3) {
            return Math.max(0.75, shorter / longer);
        }
        return shorter / longer;
    }

    if (a.length < 2 || b.length < 2) return 0;

    const getBigrams = (str: string): Set<string> => {
        const bigrams = new Set<string>();
        for (let i = 0; i < str.length - 1; i++) {
            bigrams.add(str.substring(i, i + 2));
        }
        return bigrams;
    };

    const bigramsA = getBigrams(a);
    const bigramsB = getBigrams(b);

    let intersection = 0;
    for (const bigram of bigramsA) {
        if (bigramsB.has(bigram)) intersection++;
    }

    const union = bigramsA.size + bigramsB.size - intersection;
    if (union === 0) return 0;

    return intersection / union;
}

/**
 * Calculate vendor similarity (0 to 1).
 * Compares both normalized space-separated tokens and space-stripped compact strings
 * so "FATFACE" == "Fat Face", "McDonalds" == "McDonald's", "TRADING 212" == "Trading212".
 */
export function stringSimilarity(a: string, b: string): number {
    if (a === b) return 1;
    if (!a || !b) return 0;

    const la = a.toLowerCase().trim();
    const lb = b.toLowerCase().trim();
    if (la === lb) return 1;

    const compactA = la.replace(/\s+/g, '');
    const compactB = lb.replace(/\s+/g, '');
    if (compactA && compactA === compactB) return 1;

    return Math.max(bigramSimilarity(la, lb), bigramSimilarity(compactA, compactB));
}

function dateDiffDays(dateA: string, dateB: string): number {
    const [yA, mA, dA] = dateA.split('-').map(Number);
    const [yB, mB, dB] = dateB.split('-').map(Number);
    const utcA = Date.UTC(yA, mA - 1, dA);
    const utcB = Date.UTC(yB, mB - 1, dB);
    return Math.round(Math.abs(utcA - utcB) / 86_400_000);
}

/**
 * Check imported transactions against existing transactions for duplicates.
 *
 * Detection strategy:
 * - Exact date + same amount + similar vendor (>= 0.6): very high confidence (0.85–1.0) -> isDuplicate
 * - Settlement-date shift (within dateTolerance days, e.g. ±3d) + same amount + similar vendor (>= 0.55):
 *   high confidence (0.72–0.88) -> isDuplicate
 * - Exact or near date + same amount + different vendor:
 *   medium confidence (0.42–0.58) -> isPossibleDuplicate (surfaced for review, not auto-skipped)
 */
export function detectDuplicates(
    imported: MappedTransaction[],
    existing: ExistingTransaction[],
    options?: {
        /** Account ID to scope duplicate detection (null = check all) */
        accountId?: string | null;
        /** Date tolerance in days for fuzzy/settlement matching (default: 1) */
        dateTolerance?: number;
        /** Minimum confidence to flag as high-confidence duplicate (default: 0.7) */
        confidenceThreshold?: number;
        /** Minimum confidence to flag as possible duplicate for dry-run review (default: 0.4) */
        possibleThreshold?: number;
    }
): DuplicateResult[] {
    const dateTolerance = options?.dateTolerance ?? 1;
    const confidenceThreshold = options?.confidenceThreshold ?? 0.7;
    const possibleThreshold = options?.possibleThreshold ?? 0.4;

    // Filter existing transactions by account if specified
    const scopedExisting = options?.accountId
        ? existing.filter(t => t.account_id === options.accountId)
        : existing;

    // Build a lookup by date for faster searching
    const byDate = new Map<string, ExistingTransaction[]>();
    for (const tx of scopedExisting) {
        const dateKey = tx.date;
        if (!byDate.has(dateKey)) byDate.set(dateKey, []);
        byDate.get(dateKey)!.push(tx);
    }

    // Pure UTC date-only arithmetic to avoid timezone shifts
    const getNearbyDates = (dateStr: string): string[] => {
        const dates: string[] = [dateStr];
        const [year, month, day] = dateStr.split('-').map(Number);
        for (let d = 1; d <= dateTolerance; d++) {
            const before = new Date(Date.UTC(year, month - 1, day - d));
            dates.push(before.toISOString().split('T')[0]);

            const after = new Date(Date.UTC(year, month - 1, day + d));
            dates.push(after.toISOString().split('T')[0]);
        }
        return dates;
    };

    // Prevent a single existing transaction from matching multiple high-confidence imports
    const matchedExistingIds = new Set<string>();

    return imported.map(imp => {
        let bestMatch: ExistingTransaction | undefined;
        let bestConfidence = 0;
        let bestReason = '';
        let bestDayDiff: number | undefined;

        const nearbyDates = getNearbyDates(imp.date);
        const normalizedImportVendor = normalizeVendor(imp.vendor);

        for (const checkDate of nearbyDates) {
            const candidates = byDate.get(checkDate) || [];

            for (const existingTx of candidates) {
                if (matchedExistingIds.has(existingTx.id)) continue;

                // Amount must match within 1p
                const amountMatch = Math.abs(existingTx.amount - imp.amount) < 0.01;
                if (!amountMatch) continue;

                const normalizedExistingVendor = normalizeVendor(existingTx.vendor);
                const vendorSim = stringSimilarity(normalizedImportVendor, normalizedExistingVendor);
                const dayDiff = dateDiffDays(checkDate, imp.date);
                const isExactDate = dayDiff === 0;

                let confidence = 0;
                let reason = '';

                if (isExactDate && vendorSim >= 0.6) {
                    confidence = 0.75 + vendorSim * 0.25;
                    reason = `Same date, amount, and similar vendor (${Math.round(vendorSim * 100)}% match)`;
                } else if (!isExactDate && vendorSim >= 0.55) {
                    // Settlement-date drift (±1..N days) with matching amount & vendor
                    const dateDecay = Math.min(0.14, dayDiff * 0.035);
                    confidence = Math.max(0.71, (0.9 - dateDecay) * (0.85 + 0.15 * vendorSim));
                    reason = `Same amount and similar vendor (${Math.round(vendorSim * 100)}% match), date ${dayDiff}d apart (${existingTx.date} vs ${imp.date})`;
                } else if (isExactDate) {
                    confidence = 0.55;
                    reason = `Same date and exact amount, different vendor ("${existingTx.vendor}" vs "${imp.vendor}")`;
                } else {
                    // Near-date exact amount with different merchant descriptor
                    confidence = Math.max(0.42, 0.52 - dayDiff * 0.025);
                    reason = `Exact amount within ${dayDiff}d (${existingTx.date} vs ${imp.date}), different vendor ("${existingTx.vendor}" vs "${imp.vendor}")`;
                }

                if (confidence > bestConfidence) {
                    bestConfidence = confidence;
                    bestMatch = existingTx;
                    bestReason = reason;
                    bestDayDiff = dayDiff;
                }
            }
        }

        const isDuplicate = bestConfidence >= confidenceThreshold;
        const isPossibleDuplicate = !isDuplicate && bestConfidence >= possibleThreshold && Boolean(bestMatch);

        if (bestMatch && isDuplicate) {
            matchedExistingIds.add(bestMatch.id);
        }

        return {
            imported: imp,
            isDuplicate,
            isPossibleDuplicate,
            confidence: bestConfidence,
            dayDiff: bestDayDiff,
            matchedTransaction: bestMatch,
            reason: bestReason || undefined,
        };
    });
}

/**
 * Also detect duplicates within the imported set itself.
 * This catches cases where the CSV has duplicate rows.
 */
export function detectInternalDuplicates(transactions: MappedTransaction[]): Set<number> {
    const duplicateIndices = new Set<number>();
    const seen = new Map<string, number>();

    for (let i = 0; i < transactions.length; i++) {
        const tx = transactions[i];
        const key = `${tx.date}|${tx.amount.toFixed(2)}|${normalizeVendor(tx.vendor)}`;

        if (seen.has(key)) {
            duplicateIndices.add(i);
        } else {
            seen.set(key, i);
        }
    }

    return duplicateIndices;
}
