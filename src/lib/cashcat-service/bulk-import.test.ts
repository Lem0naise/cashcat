import { describe, expect, it } from 'vitest';
import {
    buildBulkItemIdempotencyId,
    BULK_MAX_ITEMS,
    detectTransferTargetAccount,
    type AccountRef,
} from '@/lib/cashcat-service/transactions';
import { MCP_TOOLS } from '@/lib/mcp/server';

const SAMPLE_ACCOUNTS: AccountRef[] = [
    { id: 'acc-starling', name: 'Starling', type: 'checking', is_active: true },
    { id: 'acc-natwest', name: 'NatWest', type: 'checking', is_active: true },
    { id: 'acc-t212', name: 'Trading212', type: 'investment', is_active: true },
    { id: 'acc-starling-sav', name: 'Starling Savings', type: 'savings', is_active: true },
    { id: 'acc-easy-sav', name: 'Easy Savings', type: 'savings', is_active: true },
];

describe('detectTransferTargetAccount', () => {
    it('detects transfers to another account from real UK bank statement descriptions', () => {
        const m1 = detectTransferTargetAccount('INDIGO STARLING spending money', null, 'acc-natwest', SAMPLE_ACCOUNTS);
        expect(m1?.account.id).toBe('acc-starling');

        const m2 = detectTransferTargetAccount('Indigo Nolan Natwest', null, 'acc-starling', SAMPLE_ACCOUNTS);
        expect(m2?.account.id).toBe('acc-natwest');

        const m3 = detectTransferTargetAccount('TRADING 212', 'Faster Payment', 'acc-starling', SAMPLE_ACCOUNTS);
        expect(m3?.account.id).toBe('acc-t212');

        const m4 = detectTransferTargetAccount('Easy Savings', 'Monthly pot', 'acc-starling', SAMPLE_ACCOUNTS);
        expect(m4?.account.id).toBe('acc-easy-sav');
    });

    it('prefers more specific multi-word account names over shorter substrings', () => {
        const match = detectTransferTargetAccount('Transfer to Starling Savings', null, 'acc-natwest', SAMPLE_ACCOUNTS);
        expect(match?.account.id).toBe('acc-starling-sav');
    });

    it('never matches the source account itself', () => {
        const match = detectTransferTargetAccount('Starling Card Refund', null, 'acc-starling', SAMPLE_ACCOUNTS);
        expect(match).toBeNull();
    });

    it('does not falsely flag regular merchants as transfers', () => {
        expect(detectTransferTargetAccount("Sainsbury's", null, 'acc-starling', SAMPLE_ACCOUNTS)).toBeNull();
        expect(detectTransferTargetAccount('FATFACE', null, 'acc-starling', SAMPLE_ACCOUNTS)).toBeNull();
        expect(detectTransferTargetAccount("McDonald's", null, 'acc-natwest', SAMPLE_ACCOUNTS)).toBeNull();
    });
});

describe('Bulk import & reconcile MCP upgrades', () => {
    it('supports up to 1,000 rows, date_tolerance_days, allow_uncategorized, idempotency_key, and transfer items', () => {
        expect(BULK_MAX_ITEMS).toBe(1000);
        const bulkTool = MCP_TOOLS.find((t) => t.name === 'cashcat_bulk_create_transactions');
        expect(bulkTool).toBeDefined();

        const props = (bulkTool!.inputSchema as any).properties;
        expect(props.transactions.maxItems).toBe(1000);
        expect(props.date_tolerance_days.default).toBe(3);
        expect(props.allow_uncategorized).toBeDefined();
        expect(props.auto_convert_transfers.default).toBe(false);
        expect(props.idempotency_key).toBeDefined();
        expect(props.transactions.items.properties.type.enum).toContain('transfer');
        expect(props.transactions.items.properties.to_account_name).toBeDefined();
    });

    it('generates deterministic per-row UUIDs from batch idempotency_key', () => {
        const idA1 = buildBulkItemIdempotencyId('user-1', 'starling-2026', 'tx', 0);
        const idA2 = buildBulkItemIdempotencyId('user-1', 'starling-2026', 'tx', 0);
        const idB = buildBulkItemIdempotencyId('user-1', 'starling-2026', 'tx', 1);
        const idTransfer = buildBulkItemIdempotencyId('user-1', 'starling-2026', 'transfer', 0);

        expect(idA1).toBe(idA2);
        expect(idA1).not.toBe(idB);
        expect(idA1).not.toBe(idTransfer);
        expect(idA1).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    });

    it('exposes create_adjustment options on cashcat_reconcile_account', () => {
        const recTool = MCP_TOOLS.find((t) => t.name === 'cashcat_reconcile_account');
        expect(recTool).toBeDefined();
        const props = (recTool!.inputSchema as any).properties;
        expect(props.create_adjustment.default).toBe(false);
        expect(props.adjustment_vendor).toBeDefined();
        expect(props.adjustment_description).toBeDefined();
        expect(props.adjustment_category_name).toBeDefined();
    });
});
