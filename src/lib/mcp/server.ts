import { hasScope, type AuthResult, type McpScope } from '@/lib/auth-api';
import { trackServerEvent } from '@/lib/analytics';
import {
    assignBudget,
    bulkCreateTransactions,
    createAccount,
    createCategory,
    createGroup,
    createRecurringTransaction,
    createTransaction,
    createTransfer,
    deleteAccount,
    deleteCategory,
    deleteGroup,
    deleteRecurringTransaction,
    deleteTransaction,
    deleteTransfer,
    getBudgetLeft,
    getCurrentMonth,
    getFinancialOverview,
    getFullContext,
    getMonthNote,
    getSettings,
    listAccounts,
    listAssignments,
    listCategories,
    listGroups,
    listReconciliations,
    listRecurringTransactions,
    listTransactions,
    listTransfers,
    listVendorMappings,
    listVendors,
    manageVendor,
    markTransactionsReviewed,
    moveBudget,
    processDueRecurring,
    reconcileAccount,
    RECURRING_FREQUENCIES,
    ServiceError,
    setMonthNote,
    setVendorMapping,
    suggestCategoryForVendor,
    updateAccount,
    updateCategory,
    updateGroup,
    updateRecurringTransaction,
    updateSettings,
    updateTransaction,
    updateTransfer,
} from '@/lib/cashcat-service';

export const MCP_SERVER_INFO = {
    name: 'cashcat-mcp',
    version: '2.0.0',
};

export const SUPPORTED_PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'] as const;
export const DEFAULT_PROTOCOL_VERSION = '2025-06-18';

export type JsonRpcId = string | number | null;

export interface McpToolAnnotations {
    title?: string;
    readOnlyHint?: boolean;
    destructiveHint?: boolean;
    idempotentHint?: boolean;
    openWorldHint?: boolean;
}

export interface McpToolDefinition {
    name: string;
    description: string;
    requiredScope: McpScope;
    annotations: McpToolAnnotations;
    inputSchema: Record<string, unknown>;
    handler: (args: Record<string, unknown>, auth: Extract<AuthResult, { isValid: true }>) => Promise<unknown>;
}

const GET_ENDPOINTS = [
    'accounts',
    'assignments',
    'categories',
    'categories/budget-left',
    'groups',
    'transactions',
    'transfers',
    'recurring',
    'vendors',
    'vendor_mappings',
    'reconciliations',
    'settings',
    'month_note',
] as const;

function asString(v: unknown): string | undefined {
    return typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined;
}

function asNullableString(v: unknown): string | null | undefined {
    if (v === null) return null;
    return typeof v === 'string' ? v : undefined;
}

function asNumber(v: unknown): number | undefined {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
    return undefined;
}

function asBoolean(v: unknown): boolean | undefined {
    if (typeof v === 'boolean') return v;
    if (typeof v === 'string') {
        if (v.toLowerCase() === 'true' || v === '1') return true;
        if (v.toLowerCase() === 'false' || v === '0') return false;
    }
    return undefined;
}

function isRecord(v: unknown): v is Record<string, unknown> {
    return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export const MCP_TOOLS: McpToolDefinition[] = [
    // ── Read & Analysis ──────────────────────────────────────────────────────
    {
        name: 'cashcat_financial_overview',
        description:
            'Get a complete monthly budget & financial snapshot: currency, net worth, accounts (including balance, latest_transaction_date, and transaction_count per account), budget totals, overspent categories, top spending categories, cashflow, recent transactions/transfers, monthly note, and count of transactions needing review.',
        requiredScope: 'mcp:read',
        annotations: {
            title: 'Financial Overview',
            readOnlyHint: true,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            properties: {
                month: { type: 'string', description: 'Optional month in YYYY-MM format (defaults to current month).' },
                as_of_date: { type: 'string', description: 'Optional as-of date in YYYY-MM-DD within the selected month.' },
                recent_items_limit: { type: 'integer', minimum: 1, maximum: 200, default: 25 },
                include_archived: { type: 'boolean', default: false, description: 'Include archived categories in category totals and budget rows.' },
            },
        },
        handler: async (args, auth) =>
            getFinancialOverview(auth.userId, {
                month: asString(args.month),
                as_of_date: asString(args.as_of_date),
                recent_items_limit: asNumber(args.recent_items_limit),
                include_archived: asBoolean(args.include_archived),
            }),
    },
    {
        name: 'cashcat_full_context',
        description:
            'Fetch a broad, structured financial bundle across accounts, categories, groups, assignments, transactions, transfers, and budget-left for deep reviews and planning.',
        requiredScope: 'mcp:read',
        annotations: {
            title: 'Full Financial Context',
            readOnlyHint: true,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            properties: {
                month: { type: 'string', description: 'Optional month in YYYY-MM.' },
                start_date: { type: 'string', description: 'Optional start date in YYYY-MM-DD.' },
                end_date: { type: 'string', description: 'Optional end date in YYYY-MM-DD.' },
                as_of_date: { type: 'string', description: 'Optional balance as-of date in YYYY-MM-DD.' },
                include_accounts: { type: 'boolean', default: true },
                include_categories: { type: 'boolean', default: true },
                include_groups: { type: 'boolean', default: true },
                include_assignments: { type: 'boolean', default: true },
                include_transactions: { type: 'boolean', default: true },
                include_transfers: { type: 'boolean', default: true },
                include_budget_left: { type: 'boolean', default: true },
                include_archived: { type: 'boolean', default: false, description: 'Include archived categories and their budget rows.' },
                max_rows_per_endpoint: { type: 'integer', minimum: 50, maximum: 1000, default: 500 },
            },
        },
        handler: async (args, auth) =>
            getFullContext(auth.userId, {
                month: asString(args.month),
                start_date: asString(args.start_date),
                end_date: asString(args.end_date),
                as_of_date: asString(args.as_of_date),
                include_accounts: asBoolean(args.include_accounts),
                include_categories: asBoolean(args.include_categories),
                include_groups: asBoolean(args.include_groups),
                include_assignments: asBoolean(args.include_assignments),
                include_transactions: asBoolean(args.include_transactions),
                include_transfers: asBoolean(args.include_transfers),
                include_budget_left: asBoolean(args.include_budget_left),
                include_archived: asBoolean(args.include_archived),
                max_rows_per_endpoint: asNumber(args.max_rows_per_endpoint),
            }),
    },
    {
        name: 'cashcat_get',
        description:
            'Query any CashCat dataset directly: accounts, categories, categories/budget-left, groups, assignments, transactions, transfers, vendors, vendor_mappings, reconciliations, settings, or month_note.',
        requiredScope: 'mcp:read',
        annotations: {
            title: 'Query CashCat Data',
            readOnlyHint: true,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            required: ['endpoint'],
            properties: {
                endpoint: { type: 'string', enum: [...GET_ENDPOINTS] },
                query: {
                    type: 'object',
                    description:
                        'Optional filters (e.g. month, start_date, end_date, category_name, account_name, vendor, needs_review, only_overspent, include_balance, include_archived, limit, offset).',
                    additionalProperties: true,
                },
            },
        },
        handler: async (args, auth) => {
            const endpoint = asString(args.endpoint);
            const q = isRecord(args.query) ? args.query : {};
            switch (endpoint) {
                case 'accounts':
                    return {
                        endpoint,
                        data: await listAccounts(auth.userId, {
                            include_balance: asBoolean(q.include_balance) ?? true,
                            as_of_date: asString(q.as_of_date),
                            is_active: asBoolean(q.is_active),
                            type: asString(q.type),
                            q: asString(q.q),
                        }),
                    };
                case 'groups':
                    return {
                        endpoint,
                        data: await listGroups(auth.userId, {
                            month: asString(q.month),
                            include_budget_totals: asBoolean(q.include_budget_totals),
                            include_category_count: asBoolean(q.include_category_count),
                            include_archived: asBoolean(q.include_archived),
                        }),
                    };
                case 'categories':
                    return {
                        endpoint,
                        data: await listCategories(auth.userId, {
                            group_id: asString(q.group_id),
                            group_name: asString(q.group_name),
                            q: asString(q.q),
                            goal_type: asString(q.goal_type),
                            include_archived: asBoolean(q.include_archived),
                        }),
                    };
                case 'categories/budget-left':
                    return {
                        endpoint,
                        data: await getBudgetLeft(auth.userId, {
                            month: asString(q.month),
                            as_of_date: asString(q.as_of_date),
                            only_overspent: asBoolean(q.only_overspent),
                            include_zero: asBoolean(q.include_zero),
                            include_archived: asBoolean(q.include_archived),
                        }),
                    };
                case 'assignments':
                    return {
                        endpoint,
                        data: await listAssignments(auth.userId, {
                            month: asString(q.month),
                            from_month: asString(q.from_month),
                            to_month: asString(q.to_month),
                            category_id: asString(q.category_id),
                            category_name: asString(q.category_name),
                        }),
                    };
                case 'transactions': {
                    const res = await listTransactions(auth.userId, {
                        month: asString(q.month),
                        start_date: asString(q.start_date),
                        end_date: asString(q.end_date),
                        category_id: asString(q.category_id),
                        category_name: asString(q.category_name),
                        account_id: asString(q.account_id),
                        account_name: asString(q.account_name),
                        vendor: asString(q.vendor),
                        description_contains: asString(q.description_contains),
                        type: asString(q.type) as any,
                        source: asString(q.source) as any,
                        needs_review: asBoolean(q.needs_review),
                        amount_min: asNumber(q.amount_min),
                        amount_max: asNumber(q.amount_max),
                        sort: asString(q.sort) as any,
                        order: asString(q.order) as any,
                        limit: asNumber(q.limit),
                        offset: asNumber(q.offset),
                    });
                    return {
                        endpoint,
                        data: res.transactions,
                        total: res.total,
                        limit: res.limit,
                        offset: res.offset,
                    };
                }
                case 'transfers': {
                    const res = await listTransfers(auth.userId, {
                        month: asString(q.month),
                        start_date: asString(q.start_date),
                        end_date: asString(q.end_date),
                        account_id: asString(q.account_id),
                        account_name: asString(q.account_name),
                        limit: asNumber(q.limit),
                        offset: asNumber(q.offset),
                    });
                    return {
                        endpoint,
                        data: res.transfers,
                        total: res.total,
                        limit: res.limit,
                        offset: res.offset,
                    };
                }
                case 'recurring':
                    return {
                        endpoint,
                        data: await listRecurringTransactions(auth.userId, {
                            is_active: asBoolean(q.is_active),
                            only_due: asBoolean(q.only_due),
                            as_of_date: asString(q.as_of_date),
                            frequency: asString(q.frequency) as any,
                        }),
                    };
                case 'vendors':
                    return { endpoint, data: await listVendors(auth.userId, asString(q.q)) };
                case 'vendor_mappings':
                    return { endpoint, data: await listVendorMappings(auth.userId) };
                case 'reconciliations':
                    return { endpoint, data: await listReconciliations(auth.userId, asString(q.account_id)) };
                case 'settings':
                    return { endpoint, data: await getSettings(auth.userId) };
                case 'month_note':
                    return { endpoint, data: await getMonthNote(auth.userId, asString(q.month)) };
                default:
                    throw new ServiceError(400, 'invalid_parameter', `Unknown endpoint '${endpoint}'. Allowed: ${GET_ENDPOINTS.join(', ')}`);
            }
        },
    },
    {
        name: 'cashcat_suggest_category',
        description:
            'Suggest the best CashCat budget category for a merchant/vendor (e.g. from a receipt photo or bank statement). Uses saved vendor mappings, past transaction history, and merchant keyword rules.',
        requiredScope: 'mcp:read',
        annotations: {
            title: 'Suggest Category for Vendor',
            readOnlyHint: true,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            required: ['vendor'],
            properties: {
                vendor: { type: 'string', description: 'Merchant/vendor name (e.g. "Tesco Express", "Pret A Manger").' },
                description: { type: 'string', description: 'Optional receipt line items or notes for better matching.' },
            },
        },
        handler: async (args, auth) =>
            suggestCategoryForVendor(auth.userId, {
                vendor: asString(args.vendor) || '',
                description: asString(args.description),
            }),
    },

    // ── Transactions & Receipts ──────────────────────────────────────────────
    {
        name: 'cashcat_create_transaction',
        description:
            'Log a single or split transaction (payment, income, or starting balance). Pass splits[] to split one receipt across multiple categories cleanly (linked by split_group_id). Accepts category_name or category_id, account_name or account_id, auto-suggests category if omitted, checks duplicates, and supports dry_run and idempotency_key.',
        requiredScope: 'mcp:write',
        annotations: {
            title: 'Create Transaction (Single or Split)',
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            required: ['date'],
            properties: {
                amount: {
                    type: 'number',
                    description: 'Transaction total amount (required unless splits[] is provided; if both are provided, legs must sum to amount). Sign is normalized automatically.',
                },
                date: { type: 'string', description: 'Transaction date in YYYY-MM-DD format.' },
                vendor: { type: 'string', description: 'Merchant/payee name (e.g. "Sainsbury\'s").' },
                description: { type: 'string', description: 'Optional memo/notes (e.g. receipt items).' },
                type: { type: 'string', enum: ['payment', 'income', 'starting'], default: 'payment' },
                category_name: { type: 'string', description: 'Budget category name (case-insensitive match). Required for single payments unless auto-suggested.' },
                category_id: { type: 'string', description: 'Optional category UUID (alternative to category_name).' },
                account_name: { type: 'string', description: 'Optional account name (defaults to user default account).' },
                account_id: { type: 'string', description: 'Optional account UUID.' },
                splits: {
                    type: 'array',
                    minItems: 2,
                    maxItems: 30,
                    description: 'Optional split legs for multi-category receipts (e.g. £35 Groceries + £13 Household).',
                    items: {
                        type: 'object',
                        required: ['amount'],
                        properties: {
                            amount: { type: 'number' },
                            category_name: { type: 'string' },
                            category_id: { type: 'string' },
                            description: { type: 'string' },
                        },
                    },
                },
                needs_review: { type: 'boolean', description: 'Flag transaction for quick user review in CashCat UI (default true for MCP).' },
                allow_uncategorized: { type: 'boolean', default: false, description: 'If true, allows logging a payment with category_id=null (flagged for review) when no category matches.' },
                idempotency_key: { type: 'string', description: 'Optional unique key to prevent accidental double-logging on retries.' },
                skip_if_duplicate: { type: 'boolean', default: false, description: 'If true, skips insert when a likely duplicate exists.' },
                date_tolerance_days: { type: 'integer', minimum: 0, maximum: 14, default: 3, description: 'Day tolerance (±N days) for duplicate checking to handle bank settlement lag (default 3).' },
                dry_run: { type: 'boolean', default: false, description: 'If true, validates and checks duplicates without inserting.' },
            },
        },
        handler: async (args, auth) =>
            createTransaction(auth.userId, {
                amount: asNumber(args.amount),
                date: asString(args.date) || '',
                vendor: asString(args.vendor),
                description: asNullableString(args.description),
                type: (asString(args.type) as any) || 'payment',
                category_id: asNullableString(args.category_id),
                category_name: asString(args.category_name),
                account_id: asNullableString(args.account_id),
                account_name: asString(args.account_name),
                splits: Array.isArray(args.splits) ? (args.splits as any[]) : undefined,
                needs_review: asBoolean(args.needs_review),
                allow_uncategorized: asBoolean(args.allow_uncategorized),
                idempotency_key: asString(args.idempotency_key),
                skip_if_duplicate: asBoolean(args.skip_if_duplicate),
                date_tolerance_days: asNumber(args.date_tolerance_days),
                dry_run: asBoolean(args.dry_run),
                source: 'mcp',
            }),
    },
    {
        name: 'cashcat_bulk_create_transactions',
        description:
            'Batch import up to 1,000 transactions (ideal for full-year CSV bank exports, statement PDFs, screenshots, or multi-item receipts). Automatically runs per-account duplicate detection with ±3-day settlement date tolerance and relaxed vendor matching (surfacing high-confidence duplicates and medium-confidence possible_duplicates), allows unmapped vendors to import as uncategorized when needs_review/allow_uncategorized is true, detects likely internal transfers between the user\'s own CashCat accounts (suggested_transfers), and supports explicit type="transfer" rows and dry_run previews.',
        requiredScope: 'mcp:write',
        annotations: {
            title: 'Bulk Import Transactions',
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: false,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            required: ['transactions'],
            properties: {
                transactions: {
                    type: 'array',
                    minItems: 1,
                    maxItems: 1000,
                    items: {
                        type: 'object',
                        required: ['amount', 'date', 'vendor'],
                        properties: {
                            amount: { type: 'number' },
                            date: { type: 'string', description: 'YYYY-MM-DD' },
                            vendor: { type: 'string' },
                            description: { type: 'string' },
                            type: { type: 'string', enum: ['payment', 'income', 'starting', 'transfer'], default: 'payment' },
                            category_name: { type: 'string' },
                            category_id: { type: 'string' },
                            account_name: { type: 'string' },
                            account_id: { type: 'string' },
                            to_account_name: { type: 'string', description: 'Destination/counterparty account name when type="transfer".' },
                            to_account_id: { type: 'string', description: 'Destination/counterparty account UUID when type="transfer".' },
                        },
                    },
                },
                default_account_name: { type: 'string', description: 'Fallback account name for items without account specified.' },
                default_account_id: { type: 'string', description: 'Fallback account UUID.' },
                skip_duplicates: { type: 'boolean', default: true },
                date_tolerance_days: { type: 'integer', minimum: 0, maximum: 14, default: 3, description: 'Day tolerance (±N days) for duplicate detection to catch bank settlement-date drift (default 3).' },
                auto_categorize: { type: 'boolean', default: true },
                allow_uncategorized: { type: 'boolean', description: 'Allow unmapped payment vendors to import with category_id=null and needs_review=true instead of failing (defaults to needs_review, i.e. true).' },
                auto_convert_transfers: { type: 'boolean', default: false, description: 'If true, rows detected as internal transfers between your own CashCat accounts are automatically inserted into transfers instead of transactions.' },
                idempotency_key: { type: 'string', description: 'Reuse this key only for an identical retry, with rows in the original order. Use a new key for each new batch.' },
                needs_review: { type: 'boolean', default: true },
                dry_run: { type: 'boolean', default: false },
            },
        },
        handler: async (args, auth) =>
            bulkCreateTransactions(auth.userId, {
                transactions: Array.isArray(args.transactions) ? (args.transactions as any[]) : [],
                default_account_id: asString(args.default_account_id),
                default_account_name: asString(args.default_account_name),
                skip_duplicates: asBoolean(args.skip_duplicates),
                date_tolerance_days: asNumber(args.date_tolerance_days),
                auto_categorize: asBoolean(args.auto_categorize),
                allow_uncategorized: asBoolean(args.allow_uncategorized),
                auto_convert_transfers: asBoolean(args.auto_convert_transfers),
                idempotency_key: asString(args.idempotency_key),
                needs_review: asBoolean(args.needs_review),
                dry_run: asBoolean(args.dry_run),
                source: 'mcp',
            }),
    },
    {
        name: 'cashcat_update_transaction',
        description:
            'Edit an existing transaction (date, amount, vendor, description, category, account, type, or needs_review). Accepts category_name or account_name.',
        requiredScope: 'mcp:write',
        annotations: {
            title: 'Update Transaction',
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            required: ['id'],
            properties: {
                id: { type: 'string', description: 'Transaction UUID.' },
                amount: { type: 'number' },
                date: { type: 'string', description: 'YYYY-MM-DD' },
                vendor: { type: 'string' },
                description: { type: ['string', 'null'] },
                type: { type: 'string', enum: ['payment', 'income', 'starting'] },
                category_name: { type: 'string' },
                category_id: { type: ['string', 'null'] },
                account_name: { type: 'string' },
                account_id: { type: 'string' },
                needs_review: { type: 'boolean' },
                dry_run: { type: 'boolean', default: false },
            },
        },
        handler: async (args, auth) =>
            updateTransaction(auth.userId, {
                id: asString(args.id) || '',
                amount: asNumber(args.amount),
                date: asString(args.date),
                vendor: asString(args.vendor),
                description: args.description === undefined ? undefined : asNullableString(args.description),
                type: asString(args.type) as any,
                category_id: args.category_id === undefined ? undefined : asNullableString(args.category_id),
                category_name: asString(args.category_name),
                account_id: asString(args.account_id),
                account_name: asString(args.account_name),
                needs_review: asBoolean(args.needs_review),
                dry_run: asBoolean(args.dry_run),
            }),
    },
    {
        name: 'cashcat_delete_transaction',
        description: 'Permanently delete a transaction by UUID. Supports dry_run=true to preview what will be deleted.',
        requiredScope: 'mcp:write',
        annotations: {
            title: 'Delete Transaction',
            readOnlyHint: false,
            destructiveHint: true,
            idempotentHint: false,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            required: ['id'],
            properties: {
                id: { type: 'string', description: 'Transaction UUID to delete.' },
                dry_run: { type: 'boolean', default: false },
            },
        },
        handler: async (args, auth) =>
            deleteTransaction(auth.userId, {
                id: asString(args.id) || '',
                dry_run: asBoolean(args.dry_run),
            }),
    },
    {
        name: 'cashcat_mark_reviewed',
        description: 'Clear the needs_review flag on specific transaction IDs or all pending MCP-logged transactions.',
        requiredScope: 'mcp:write',
        annotations: {
            title: 'Mark Transactions Reviewed',
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            properties: {
                ids: { type: 'array', items: { type: 'string' }, description: 'Specific transaction UUIDs to mark reviewed.' },
                all: { type: 'boolean', default: false, description: 'If true, marks all unreviewed transactions as reviewed.' },
            },
        },
        handler: async (args, auth) =>
            markTransactionsReviewed(auth.userId, {
                ids: Array.isArray(args.ids) ? args.ids.map(String) : undefined,
                all: asBoolean(args.all),
            }),
    },

    // ── Recurring & Scheduled Transactions ───────────────────────────────────
    {
        name: 'cashcat_list_recurring',
        description:
            'List scheduled & recurring transactions (rent, salary, subscriptions, bills), including whether each schedule is currently due.',
        requiredScope: 'mcp:read',
        annotations: {
            title: 'List Recurring Transactions',
            readOnlyHint: true,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            properties: {
                is_active: { type: 'boolean', description: 'Filter by active/paused schedules.' },
                only_due: { type: 'boolean', default: false, description: 'If true, returns only schedules due on or before as_of_date.' },
                as_of_date: { type: 'string', description: 'Optional YYYY-MM-DD date to check due status (defaults to today).' },
                frequency: { type: 'string', enum: [...RECURRING_FREQUENCIES] },
            },
        },
        handler: async (args, auth) =>
            listRecurringTransactions(auth.userId, {
                is_active: asBoolean(args.is_active),
                only_due: asBoolean(args.only_due),
                as_of_date: asString(args.as_of_date),
                frequency: asString(args.frequency) as any,
            }),
    },
    {
        name: 'cashcat_create_recurring',
        description:
            'Create a recurring or scheduled transaction (e.g. monthly rent, weekly groceries, salary, or a one-off future scheduled bill). Accepts category_name and account_name.',
        requiredScope: 'mcp:write',
        annotations: {
            title: 'Create Recurring / Scheduled Transaction',
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: false,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            required: ['vendor', 'amount', 'frequency', 'next_date'],
            properties: {
                vendor: { type: 'string', description: 'Payee/source (e.g. "Landlord", "Spotify", "Employer Salary").' },
                amount: { type: 'number', description: 'Amount (sign normalized by type).' },
                type: { type: 'string', enum: ['payment', 'income'], default: 'payment' },
                frequency: { type: 'string', enum: [...RECURRING_FREQUENCIES], description: 'daily, weekly, biweekly, monthly, quarterly, yearly, or once (for a single scheduled future transaction).' },
                next_date: { type: 'string', description: 'Next due date in YYYY-MM-DD.' },
                end_date: { type: ['string', 'null'], description: 'Optional end date in YYYY-MM-DD.' },
                description: { type: 'string' },
                category_name: { type: 'string' },
                category_id: { type: 'string' },
                account_name: { type: 'string' },
                account_id: { type: 'string' },
                auto_post: { type: 'boolean', default: false, description: 'If true, eligible for automatic posting when due.' },
                dry_run: { type: 'boolean', default: false },
            },
        },
        handler: async (args, auth) =>
            createRecurringTransaction(auth.userId, {
                vendor: asString(args.vendor) || '',
                amount: asNumber(args.amount) as number,
                type: (asString(args.type) as any) || 'payment',
                frequency: asString(args.frequency) as any,
                next_date: asString(args.next_date) || '',
                end_date: args.end_date === undefined ? undefined : asNullableString(args.end_date),
                description: asNullableString(args.description),
                category_id: asNullableString(args.category_id),
                category_name: asString(args.category_name),
                account_id: asNullableString(args.account_id),
                account_name: asString(args.account_name),
                auto_post: asBoolean(args.auto_post),
                dry_run: asBoolean(args.dry_run),
            }),
    },
    {
        name: 'cashcat_update_recurring',
        description:
            'Update, pause/resume (is_active), or skip the next occurrence (skip_next=true) of a recurring/scheduled transaction.',
        requiredScope: 'mcp:write',
        annotations: {
            title: 'Update Recurring Transaction',
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            required: ['id'],
            properties: {
                id: { type: 'string' },
                vendor: { type: 'string' },
                amount: { type: 'number' },
                type: { type: 'string', enum: ['payment', 'income'] },
                description: { type: ['string', 'null'] },
                category_name: { type: 'string' },
                category_id: { type: ['string', 'null'] },
                account_name: { type: 'string' },
                account_id: { type: 'string' },
                frequency: { type: 'string', enum: [...RECURRING_FREQUENCIES] },
                next_date: { type: 'string' },
                end_date: { type: ['string', 'null'] },
                auto_post: { type: 'boolean' },
                is_active: { type: 'boolean' },
                skip_next: { type: 'boolean', default: false, description: 'Advance next_date to the following period without posting a transaction.' },
                dry_run: { type: 'boolean', default: false },
            },
        },
        handler: async (args, auth) =>
            updateRecurringTransaction(auth.userId, {
                id: asString(args.id) || '',
                vendor: asString(args.vendor),
                amount: asNumber(args.amount),
                type: asString(args.type) as any,
                description: args.description === undefined ? undefined : asNullableString(args.description),
                category_id: args.category_id === undefined ? undefined : asNullableString(args.category_id),
                category_name: asString(args.category_name),
                account_id: asString(args.account_id),
                account_name: asString(args.account_name),
                frequency: asString(args.frequency) as any,
                next_date: asString(args.next_date),
                end_date: args.end_date === undefined ? undefined : asNullableString(args.end_date),
                auto_post: asBoolean(args.auto_post),
                is_active: asBoolean(args.is_active),
                skip_next: asBoolean(args.skip_next),
                dry_run: asBoolean(args.dry_run),
            }),
    },
    {
        name: 'cashcat_delete_recurring',
        description: 'Delete a recurring/scheduled transaction rule (does not delete already-posted past transactions).',
        requiredScope: 'mcp:write',
        annotations: {
            title: 'Delete Recurring Transaction',
            readOnlyHint: false,
            destructiveHint: true,
            idempotentHint: false,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            required: ['id'],
            properties: {
                id: { type: 'string' },
                dry_run: { type: 'boolean', default: false },
            },
        },
        handler: async (args, auth) =>
            deleteRecurringTransaction(auth.userId, {
                id: asString(args.id) || '',
                dry_run: asBoolean(args.dry_run),
            }),
    },
    {
        name: 'cashcat_process_due_recurring',
        description:
            'Post all due recurring/scheduled transactions up to as_of_date (idempotent, never double-posts the same date) and advance each schedule to its next date.',
        requiredScope: 'mcp:write',
        annotations: {
            title: 'Post Due Recurring Transactions',
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            properties: {
                as_of_date: { type: 'string', description: 'Optional YYYY-MM-DD cutoff (defaults to today).' },
                ids: { type: 'array', items: { type: 'string' }, description: 'Optional specific recurring schedule IDs to post.' },
                auto_post_only: { type: 'boolean', default: false },
                dry_run: { type: 'boolean', default: false },
            },
        },
        handler: async (args, auth) =>
            processDueRecurring(auth.userId, {
                as_of_date: asString(args.as_of_date),
                ids: Array.isArray(args.ids) ? args.ids.map(String) : undefined,
                auto_post_only: asBoolean(args.auto_post_only),
                dry_run: asBoolean(args.dry_run),
            }),
    },

    // ── Budget Assignments & Rollover Moves ──────────────────────────────────
    {
        name: 'cashcat_assign_budget',
        description:
            'Assign budget money to a category for a given month. Provide either assigned (absolute amount) or delta (add/subtract relative amount). Accepts category_name or category_id.',
        requiredScope: 'mcp:write',
        annotations: {
            title: 'Assign Budget to Category',
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            properties: {
                category_name: { type: 'string', description: 'Category name (case-insensitive).' },
                category_id: { type: 'string', description: 'Category UUID.' },
                month: { type: 'string', description: 'Target month YYYY-MM (defaults to current month).' },
                assigned: { type: 'number', description: 'Absolute amount to assign for the month.' },
                delta: { type: 'number', description: 'Relative amount to add (positive) or remove (negative).' },
                dry_run: { type: 'boolean', default: false },
            },
        },
        handler: async (args, auth) =>
            assignBudget(auth.userId, {
                category_id: asString(args.category_id),
                category_name: asString(args.category_name),
                month: asString(args.month),
                assigned: asNumber(args.assigned),
                delta: asNumber(args.delta),
                dry_run: asBoolean(args.dry_run),
            }),
    },
    {
        name: 'cashcat_move_budget',
        description:
            'Move budgeted money from one category to another within a month (ideal for covering overspending). Accepts category names or UUIDs.',
        requiredScope: 'mcp:write',
        annotations: {
            title: 'Move Budget Between Categories',
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: false,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            required: ['amount'],
            properties: {
                from_category_name: { type: 'string' },
                from_category_id: { type: 'string' },
                to_category_name: { type: 'string' },
                to_category_id: { type: 'string' },
                month: { type: 'string', description: 'Month in YYYY-MM (defaults to current month).' },
                amount: { type: 'number', minimum: 0.01, description: 'Positive amount to move.' },
                dry_run: { type: 'boolean', default: false },
            },
        },
        handler: async (args, auth) =>
            moveBudget(auth.userId, {
                from_category_id: asString(args.from_category_id),
                from_category_name: asString(args.from_category_name),
                to_category_id: asString(args.to_category_id),
                to_category_name: asString(args.to_category_name),
                month: asString(args.month),
                amount: asNumber(args.amount) as number,
                dry_run: asBoolean(args.dry_run),
            }),
    },

    // ── Transfers ────────────────────────────────────────────────────────────
    {
        name: 'cashcat_create_transfer',
        description: 'Record a money transfer between two of the user\'s accounts (by account names or UUIDs).',
        requiredScope: 'mcp:write',
        annotations: {
            title: 'Create Account Transfer',
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            required: ['amount', 'date'],
            properties: {
                from_account_name: { type: 'string' },
                from_account_id: { type: 'string' },
                to_account_name: { type: 'string' },
                to_account_id: { type: 'string' },
                amount: { type: 'number', minimum: 0.01 },
                date: { type: 'string', description: 'YYYY-MM-DD' },
                description: { type: 'string' },
                idempotency_key: { type: 'string' },
                dry_run: { type: 'boolean', default: false },
            },
        },
        handler: async (args, auth) =>
            createTransfer(auth.userId, {
                from_account_id: asString(args.from_account_id),
                from_account_name: asString(args.from_account_name),
                to_account_id: asString(args.to_account_id),
                to_account_name: asString(args.to_account_name),
                amount: asNumber(args.amount) as number,
                date: asString(args.date) || '',
                description: asNullableString(args.description),
                idempotency_key: asString(args.idempotency_key),
                dry_run: asBoolean(args.dry_run),
            }),
    },
    {
        name: 'cashcat_update_transfer',
        description: 'Update an existing account transfer.',
        requiredScope: 'mcp:write',
        annotations: {
            title: 'Update Account Transfer',
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            required: ['id'],
            properties: {
                id: { type: 'string' },
                from_account_name: { type: 'string' },
                from_account_id: { type: 'string' },
                to_account_name: { type: 'string' },
                to_account_id: { type: 'string' },
                amount: { type: 'number', minimum: 0.01 },
                date: { type: 'string' },
                description: { type: ['string', 'null'] },
                dry_run: { type: 'boolean', default: false },
            },
        },
        handler: async (args, auth) =>
            updateTransfer(auth.userId, {
                id: asString(args.id) || '',
                from_account_id: asString(args.from_account_id),
                from_account_name: asString(args.from_account_name),
                to_account_id: asString(args.to_account_id),
                to_account_name: asString(args.to_account_name),
                amount: asNumber(args.amount),
                date: asString(args.date),
                description: args.description === undefined ? undefined : asNullableString(args.description),
                dry_run: asBoolean(args.dry_run),
            }),
    },
    {
        name: 'cashcat_delete_transfer',
        description: 'Delete an account transfer by UUID.',
        requiredScope: 'mcp:write',
        annotations: {
            title: 'Delete Account Transfer',
            readOnlyHint: false,
            destructiveHint: true,
            idempotentHint: false,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            required: ['id'],
            properties: {
                id: { type: 'string' },
                dry_run: { type: 'boolean', default: false },
            },
        },
        handler: async (args, auth) =>
            deleteTransfer(auth.userId, {
                id: asString(args.id) || '',
                dry_run: asBoolean(args.dry_run),
            }),
    },

    // ── Accounts ─────────────────────────────────────────────────────────────
    {
        name: 'cashcat_create_account',
        description: 'Create a bank, savings, credit card, or cash account (optionally with a starting balance).',
        requiredScope: 'mcp:write',
        annotations: {
            title: 'Create Account',
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: false,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            required: ['name'],
            properties: {
                name: { type: 'string', description: 'Account name (e.g. "Monzo Current", "Savings Pot").' },
                type: { type: 'string', description: 'Account type (e.g. checking, savings, credit, cash, investment).', default: 'checking' },
                is_default: { type: 'boolean' },
                starting_balance: { type: 'number', description: 'Optional opening balance (creates a starting transaction).' },
                starting_date: { type: 'string', description: 'Optional YYYY-MM-DD date for starting balance.' },
                dry_run: { type: 'boolean', default: false },
            },
        },
        handler: async (args, auth) =>
            createAccount(auth.userId, {
                name: asString(args.name) || '',
                type: asString(args.type),
                is_default: asBoolean(args.is_default),
                starting_balance: asNumber(args.starting_balance),
                starting_date: asString(args.starting_date),
                dry_run: asBoolean(args.dry_run),
            }),
    },
    {
        name: 'cashcat_update_account',
        description: 'Rename an account, change its type, set it as default, or archive/unarchive it.',
        requiredScope: 'mcp:write',
        annotations: {
            title: 'Update Account',
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            properties: {
                account_id: { type: 'string' },
                account_name: { type: 'string' },
                name: { type: 'string', description: 'New account name.' },
                type: { type: 'string' },
                is_default: { type: 'boolean' },
                is_active: { type: 'boolean' },
                dry_run: { type: 'boolean', default: false },
            },
        },
        handler: async (args, auth) =>
            updateAccount(auth.userId, {
                account_id: asString(args.account_id),
                account_name: asString(args.account_name),
                name: asString(args.name),
                type: asString(args.type),
                is_default: asBoolean(args.is_default),
                is_active: asBoolean(args.is_active),
                dry_run: asBoolean(args.dry_run),
            }),
    },
    {
        name: 'cashcat_delete_account',
        description: 'Delete an unused account, or archive it when archive_if_in_use=true.',
        requiredScope: 'mcp:write',
        annotations: {
            title: 'Delete or Archive Account',
            readOnlyHint: false,
            destructiveHint: true,
            idempotentHint: false,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            properties: {
                account_id: { type: 'string' },
                account_name: { type: 'string' },
                archive_if_in_use: { type: 'boolean', default: true },
                dry_run: { type: 'boolean', default: false },
            },
        },
        handler: async (args, auth) =>
            deleteAccount(auth.userId, {
                account_id: asString(args.account_id),
                account_name: asString(args.account_name),
                archive_if_in_use: asBoolean(args.archive_if_in_use),
                dry_run: asBoolean(args.dry_run),
            }),
    },

    // ── Groups & Categories ──────────────────────────────────────────────────
    {
        name: 'cashcat_create_group',
        description: 'Create a new budget category group (e.g. "Bills", "Food", "Savings Goals").',
        requiredScope: 'mcp:write',
        annotations: {
            title: 'Create Budget Group',
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: false,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            required: ['name'],
            properties: {
                name: { type: 'string' },
                dry_run: { type: 'boolean', default: false },
            },
        },
        handler: async (args, auth) =>
            createGroup(auth.userId, { name: asString(args.name) || '', dry_run: asBoolean(args.dry_run) }),
    },
    {
        name: 'cashcat_update_group',
        description: 'Rename an existing budget group.',
        requiredScope: 'mcp:write',
        annotations: {
            title: 'Update Budget Group',
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            required: ['name'],
            properties: {
                group_id: { type: 'string' },
                group_name: { type: 'string' },
                name: { type: 'string', description: 'New group name.' },
                dry_run: { type: 'boolean', default: false },
            },
        },
        handler: async (args, auth) =>
            updateGroup(auth.userId, {
                group_id: asString(args.group_id),
                group_name: asString(args.group_name),
                name: asString(args.name) || '',
                dry_run: asBoolean(args.dry_run),
            }),
    },
    {
        name: 'cashcat_delete_group',
        description: 'Delete an empty budget group.',
        requiredScope: 'mcp:write',
        annotations: {
            title: 'Delete Budget Group',
            readOnlyHint: false,
            destructiveHint: true,
            idempotentHint: false,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            properties: {
                group_id: { type: 'string' },
                group_name: { type: 'string' },
                dry_run: { type: 'boolean', default: false },
            },
        },
        handler: async (args, auth) =>
            deleteGroup(auth.userId, {
                group_id: asString(args.group_id),
                group_name: asString(args.group_name),
                dry_run: asBoolean(args.dry_run),
            }),
    },
    {
        name: 'cashcat_create_category',
        description:
            'Create a new budget category inside a group (by group_name or group_id), with optional monthly goal, goal_type, rollover_enabled, and timeframe.',
        requiredScope: 'mcp:write',
        annotations: {
            title: 'Create Budget Category',
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: false,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            required: ['name'],
            properties: {
                name: { type: 'string' },
                group_name: { type: 'string' },
                group_id: { type: 'string' },
                goal: { type: ['number', 'null'] },
                goal_type: { type: 'string', enum: ['spending', 'savings', 'emergency_fund'], default: 'spending' },
                rollover_enabled: { type: 'boolean', default: true },
                timeframe: {
                    type: 'object',
                    properties: {
                        type: { type: 'string', enum: ['monthly', 'yearly', 'once'] },
                        start_date: { type: 'string' },
                        end_date: { type: 'string' },
                    },
                },
                dry_run: { type: 'boolean', default: false },
            },
        },
        handler: async (args, auth) =>
            createCategory(auth.userId, {
                name: asString(args.name) || '',
                group_id: asString(args.group_id),
                group_name: asString(args.group_name),
                goal: args.goal === null ? null : asNumber(args.goal),
                goal_type: asString(args.goal_type) as any,
                rollover_enabled: asBoolean(args.rollover_enabled),
                timeframe: isRecord(args.timeframe) ? (args.timeframe as any) : undefined,
                dry_run: asBoolean(args.dry_run),
            }),
    },
    {
        name: 'cashcat_update_category',
        description: 'Update a category\'s name, group, monthly goal, goal_type, rollover setting, timeframe, or archive/restore it with archived=true/false.',
        requiredScope: 'mcp:write',
        annotations: {
            title: 'Update Budget Category',
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            properties: {
                category_id: { type: 'string' },
                category_name: { type: 'string' },
                name: { type: 'string' },
                group_id: { type: 'string' },
                group_name: { type: 'string' },
                goal: { type: ['number', 'null'] },
                goal_type: { type: 'string', enum: ['spending', 'savings', 'emergency_fund'] },
                rollover_enabled: { type: 'boolean' },
                timeframe: { type: 'object' },
                archived: { type: 'boolean', description: 'true archives the category (keeps history); false restores it.' },
                dry_run: { type: 'boolean', default: false },
            },
        },
        handler: async (args, auth) =>
            updateCategory(auth.userId, {
                category_id: asString(args.category_id),
                category_name: asString(args.category_name),
                name: asString(args.name),
                group_id: asString(args.group_id),
                group_name: asString(args.group_name),
                goal: args.goal === undefined ? undefined : args.goal === null ? null : asNumber(args.goal),
                goal_type: asString(args.goal_type) as any,
                rollover_enabled: asBoolean(args.rollover_enabled),
                timeframe: isRecord(args.timeframe) ? (args.timeframe as any) : undefined,
                archived: asBoolean(args.archived),
                dry_run: asBoolean(args.dry_run),
            }),
    },
    {
        name: 'cashcat_delete_category',
        description: 'Delete an unused budget category, or archive it when archive_if_in_use=true and transactions still reference it.',
        requiredScope: 'mcp:write',
        annotations: {
            title: 'Delete Budget Category',
            readOnlyHint: false,
            destructiveHint: true,
            idempotentHint: false,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            properties: {
                category_id: { type: 'string' },
                category_name: { type: 'string' },
                archive_if_in_use: {
                    type: 'boolean',
                    default: true,
                    description: 'Archive instead of failing when transactions reference the category. Only unused categories are deleted.',
                },
                dry_run: { type: 'boolean', default: false },
            },
        },
        handler: async (args, auth) =>
            deleteCategory(auth.userId, {
                category_id: asString(args.category_id),
                category_name: asString(args.category_name),
                archive_if_in_use: asBoolean(args.archive_if_in_use) ?? true,
                dry_run: asBoolean(args.dry_run),
            }),
    },

    // ── Vendors, Mappings, Reconciliation, Notes & Settings ──────────────────
    {
        name: 'cashcat_manage_vendor',
        description: 'Create, rename, or delete a saved vendor entry.',
        requiredScope: 'mcp:write',
        annotations: {
            title: 'Manage Vendor',
            readOnlyHint: false,
            destructiveHint: true,
            idempotentHint: false,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            required: ['action'],
            properties: {
                action: { type: 'string', enum: ['create', 'rename', 'delete'] },
                vendor_id: { type: 'string' },
                name: { type: 'string', description: 'Vendor name (for create).' },
                new_name: { type: 'string', description: 'New vendor name (for rename).' },
            },
        },
        handler: async (args, auth) =>
            manageVendor(auth.userId, {
                action: asString(args.action) as any,
                vendor_id: asString(args.vendor_id),
                name: asString(args.name),
                new_name: asString(args.new_name),
            }),
    },
    {
        name: 'cashcat_set_vendor_mapping',
        description:
            'Save a persistent vendor → category rule (used by CSV imports and cashcat_suggest_category so future receipts from this merchant auto-categorize).',
        requiredScope: 'mcp:write',
        annotations: {
            title: 'Save Vendor Category Rule',
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            required: ['vendor_pattern'],
            properties: {
                vendor_pattern: { type: 'string', description: 'Vendor text to match (e.g. "Tesco", "Spotify").' },
                category_name: { type: 'string' },
                category_id: { type: 'string' },
            },
        },
        handler: async (args, auth) =>
            setVendorMapping(auth.userId, {
                vendor_pattern: asString(args.vendor_pattern) || '',
                category_id: asString(args.category_id),
                category_name: asString(args.category_name),
            }),
    },
    {
        name: 'cashcat_reconcile_account',
        description:
            'Compare a real bank or investment balance against CashCat\'s computed balance for an account, report any discrepancy, optionally create a balance adjustment transaction (ideal for investment accounts like Trading 212 or interest/FX drift), and record a reconciliation checkpoint.',
        requiredScope: 'mcp:write',
        annotations: {
            title: 'Reconcile Bank Account',
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: false,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            required: ['bank_balance'],
            properties: {
                account_name: { type: 'string' },
                account_id: { type: 'string' },
                bank_balance: { type: 'number', description: 'Current balance shown in the user\'s bank or investment app.' },
                as_of_date: { type: 'string', description: 'Optional YYYY-MM-DD date (defaults to today).' },
                create_adjustment: {
                    type: 'boolean',
                    default: false,
                    description: 'If true and discrepancy != 0, automatically creates an income (gain) or payment (loss) balance adjustment transaction so CashCat matches bank_balance.',
                },
                adjustment_vendor: { type: 'string', description: 'Optional vendor name for the adjustment transaction (default: "Balance Adjustment").' },
                adjustment_description: { type: 'string', description: 'Optional memo/description for the adjustment transaction.' },
                adjustment_category_name: { type: 'string', description: 'Optional category name if discrepancy is negative (defaults to uncategorized if omitted).' },
                adjustment_category_id: { type: 'string', description: 'Optional category UUID if discrepancy is negative.' },
                dry_run: { type: 'boolean', default: false, description: 'If true, checks discrepancy and previews any adjustment without saving.' },
            },
        },
        handler: async (args, auth) =>
            reconcileAccount(auth.userId, {
                account_id: asString(args.account_id),
                account_name: asString(args.account_name),
                bank_balance: asNumber(args.bank_balance) as number,
                as_of_date: asString(args.as_of_date),
                create_adjustment: asBoolean(args.create_adjustment),
                adjustment_vendor: asString(args.adjustment_vendor),
                adjustment_description: asString(args.adjustment_description),
                adjustment_category_id: asNullableString(args.adjustment_category_id),
                adjustment_category_name: asString(args.adjustment_category_name),
                dry_run: asBoolean(args.dry_run),
            }),
    },
    {
        name: 'cashcat_set_month_note',
        description: 'Set or clear the monthly reminder note shown in CashCat for a given month.',
        requiredScope: 'mcp:write',
        annotations: {
            title: 'Set Monthly Budget Note',
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            required: ['reminder'],
            properties: {
                month: { type: 'string', description: 'YYYY-MM (defaults to current month).' },
                reminder: { type: ['string', 'null'], description: 'Note text, or null to clear.' },
            },
        },
        handler: async (args, auth) =>
            setMonthNote(auth.userId, {
                month: asString(args.month),
                reminder: args.reminder === null ? null : (asString(args.reminder) ?? null),
            }),
    },
    {
        name: 'cashcat_update_settings',
        description: 'Update user settings such as preferred currency (e.g. GBP, USD, EUR) or default landing page.',
        requiredScope: 'mcp:write',
        annotations: {
            title: 'Update User Settings',
            readOnlyHint: false,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: false,
        },
        inputSchema: {
            type: 'object',
            additionalProperties: false,
            properties: {
                currency: { type: 'string', description: 'Currency code or symbol (e.g. "£", "GBP", "$", "EUR").' },
                landing: { type: 'string' },
            },
        },
        handler: async (args, auth) =>
            updateSettings(auth.userId, {
                currency: asString(args.currency),
                landing: asString(args.landing),
            }),
    },
];

const TOOL_MAP = new Map(MCP_TOOLS.map((t) => [t.name, t]));

export const MCP_RESOURCES = [
    {
        uri: 'cashcat://budget/current',
        name: 'Current Month Budget Overview',
        description: 'Live snapshot of the current month: accounts, budget-left per category, overspending, and recent activity.',
        mimeType: 'application/json',
    },
    {
        uri: 'cashcat://accounts',
        name: 'Accounts & Balances',
        description: 'All user accounts with computed current balances.',
        mimeType: 'application/json',
    },
    {
        uri: 'cashcat://categories',
        name: 'Groups & Categories',
        description: 'Complete list of budget groups and categories with goals.',
        mimeType: 'application/json',
    },
    {
        uri: 'cashcat://settings',
        name: 'User Settings',
        description: 'Preferred currency and workspace settings.',
        mimeType: 'application/json',
    },
] as const;

export const MCP_PROMPTS = [
    {
        name: 'log-receipt',
        description: 'Extract merchant, date, amount, and category from a receipt photo or pasted text and log it to CashCat.',
        arguments: [
            { name: 'account_name', description: 'Optional account name to charge (defaults to primary account).', required: false },
        ],
    },
    {
        name: 'import-statement',
        description: 'Parse transactions from a bank statement PDF, screenshot, or CSV snippet, deduplicate, and bulk import into CashCat.',
        arguments: [
            { name: 'account_name', description: 'Account name matching the statement.', required: false },
        ],
    },
    {
        name: 'monthly-check-in',
        description: 'Audit this month\'s zero-based budget, surface overspent categories, and propose budget moves to balance.',
        arguments: [
            { name: 'month', description: 'Month in YYYY-MM format (defaults to current month).', required: false },
        ],
    },
    {
        name: 'reconcile-bank',
        description: 'Compare your real bank app balance against CashCat and investigate any discrepancy.',
        arguments: [
            { name: 'account_name', description: 'Account name to reconcile.', required: true },
            { name: 'bank_balance', description: 'Current balance shown in your bank app.', required: true },
        ],
    },
    {
        name: 'setup-budget',
        description: 'Guided setup for creating accounts, groups, categories, goals, and initial assignments in CashCat.',
        arguments: [],
    },
] as const;

export function buildPromptMessages(name: string, args: Record<string, string>) {
    switch (name) {
        case 'log-receipt':
            return {
                description: 'Log a receipt photo or text into CashCat safely.',
                messages: [
                    {
                        role: 'user',
                        content: {
                            type: 'text',
                            text: [
                                'I want to log a receipt into CashCat.',
                                args.account_name ? `Use account "${args.account_name}".` : 'Use my default account unless the receipt specifies another.',
                                'Please:',
                                '1. Extract the vendor, date (YYYY-MM-DD), total amount, and brief item summary. If the receipt spans multiple budget categories (e.g. Groceries + Household), break it into splits[].',
                                '2. Call cashcat_suggest_category for the vendor (or each split group) to pick the right budget categories.',
                                '3. Call cashcat_create_transaction (with splits[] if multi-category) and dry_run=true first to check for duplicates and verify resolved category/account.',
                                '4. Show me a concise 1-line summary (Vendor, Date, Amount, Category, Account, Duplicate status) and ask to confirm, or if I already said to log it directly and there is no duplicate warning, go ahead and commit it.',
                            ].join('\n'),
                        },
                    },
                ],
            };
        case 'import-statement':
            return {
                description: 'Extract and bulk import bank statement transactions into CashCat.',
                messages: [
                    {
                        role: 'user',
                        content: {
                            type: 'text',
                            text: [
                                'I am sharing a bank statement (PDF, screenshot, or text) to import into CashCat.',
                                args.account_name ? `Target account: "${args.account_name}".` : 'First check my accounts with cashcat_get(endpoint="accounts") to pick the right account.',
                                'Please:',
                                '1. Extract every transaction (date YYYY-MM-DD, vendor, amount, payment vs income, short description).',
                                '2. Call cashcat_bulk_create_transactions with dry_run=true and skip_duplicates=true.',
                                '3. Present a clean markdown table of ready-to-import transactions, detected duplicates, and any uncategorized items.',
                                '4. Wait for my confirmation before calling cashcat_bulk_create_transactions with dry_run=false.',
                            ].join('\n'),
                        },
                    },
                ],
            };
        case 'monthly-check-in': {
            const month = args.month || getCurrentMonth();
            return {
                description: `Monthly zero-based budget check-in for ${month}.`,
                messages: [
                    {
                        role: 'user',
                        content: {
                            type: 'text',
                            text: [
                                `Run my CashCat monthly check-in for ${month}.`,
                                '1. Call cashcat_financial_overview for this month.',
                                '2. Summarize net worth, total assigned vs spent, and any transactions waiting for review.',
                                '3. Highlight every overspent category and suggest concrete cashcat_move_budget transfers from categories with surplus.',
                                '4. Ask if I want you to execute those budget moves.',
                            ].join('\n'),
                        },
                    },
                ],
            };
        }
        case 'reconcile-bank':
            return {
                description: 'Reconcile a bank account against CashCat.',
                messages: [
                    {
                        role: 'user',
                        content: {
                            type: 'text',
                            text: [
                                `Reconcile my CashCat account "${args.account_name || 'default'}" against my real bank balance of ${args.bank_balance || '(ask me)'}.`,
                                '1. Call cashcat_reconcile_account with dry_run=true to compute the exact discrepancy.',
                                '2. If there is a discrepancy, fetch recent transactions and transfers for this account to spot likely missing or duplicate entries.',
                                '3. Once matched (or if I confirm), record the reconciliation checkpoint with dry_run=false.',
                            ].join('\n'),
                        },
                    },
                ],
            };
        case 'setup-budget':
            return {
                description: 'Set up a zero-based budget in CashCat.',
                messages: [
                    {
                        role: 'user',
                        content: {
                            type: 'text',
                            text: [
                                'Help me set up my zero-based budget in CashCat.',
                                'First inspect my existing accounts, groups, and categories with cashcat_full_context.',
                                'Then walk me through creating any missing accounts (with starting balances), groups, categories with monthly goals, and assigning this month\'s income.',
                            ].join('\n'),
                        },
                    },
                ],
            };
        default:
            throw new ServiceError(404, 'not_found', `Unknown prompt: ${name}`);
    }
}

export async function readResource(uri: string, auth: Extract<AuthResult, { isValid: true }>) {
    if (!hasScope(auth, 'mcp:read')) {
        throw new ServiceError(403, 'insufficient_scope', 'Missing mcp:read scope.');
    }

    switch (uri) {
        case 'cashcat://budget/current': {
            const overview = await getFinancialOverview(auth.userId);
            return {
                contents: [
                    {
                        uri,
                        mimeType: 'application/json',
                        text: JSON.stringify(overview, null, 2),
                    },
                ],
            };
        }
        case 'cashcat://accounts': {
            const accounts = await listAccounts(auth.userId, { include_balance: true });
            return {
                contents: [
                    {
                        uri,
                        mimeType: 'application/json',
                        text: JSON.stringify(accounts, null, 2),
                    },
                ],
            };
        }
        case 'cashcat://categories': {
            const [groups, categories] = await Promise.all([
                listGroups(auth.userId, { include_category_count: true }),
                listCategories(auth.userId),
            ]);
            return {
                contents: [
                    {
                        uri,
                        mimeType: 'application/json',
                        text: JSON.stringify({ groups, categories }, null, 2),
                    },
                ],
            };
        }
        case 'cashcat://settings': {
            const settings = await getSettings(auth.userId);
            return {
                contents: [
                    {
                        uri,
                        mimeType: 'application/json',
                        text: JSON.stringify(settings, null, 2),
                    },
                ],
            };
        }
        default:
            throw new ServiceError(404, 'not_found', `Unknown resource URI: ${uri}`);
    }
}

export interface JsonRpcResponse {
    jsonrpc: '2.0';
    id: JsonRpcId;
    result?: unknown;
    error?: {
        code: number;
        message: string;
        data?: unknown;
    };
}

export async function handleJsonRpcMessage(
    payload: unknown,
    auth: Extract<AuthResult, { isValid: true }>
): Promise<JsonRpcResponse | null> {
    if (!isRecord(payload)) {
        return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } };
    }

    const id: JsonRpcId =
        typeof payload.id === 'string' || typeof payload.id === 'number' || payload.id === null
            ? payload.id
            : null;

    if (payload.jsonrpc !== '2.0') {
        return { jsonrpc: '2.0', id, error: { code: -32600, message: 'Invalid Request: jsonrpc must be "2.0"' } };
    }

    const method = payload.method;
    if (typeof method !== 'string') {
        return { jsonrpc: '2.0', id, error: { code: -32600, message: 'Invalid Request: missing method' } };
    }

    // Notifications produce no JSON-RPC response body (route returns 202 Accepted)
    if (method.startsWith('notifications/')) {
        return null;
    }

    if (method === 'initialize') {
        const params = isRecord(payload.params) ? payload.params : {};
        const requestedVersion = asString(params.protocolVersion);
        const negotiatedVersion =
            requestedVersion && (SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(requestedVersion)
                ? requestedVersion
                : DEFAULT_PROTOCOL_VERSION;

        trackServerEvent('mcp_initialized', { auth_method: auth.authMethod, protocol: negotiatedVersion }, '/api/mcp');
        return {
            jsonrpc: '2.0',
            id,
            result: {
                protocolVersion: negotiatedVersion,
                capabilities: {
                    tools: { listChanged: false },
                    resources: { subscribe: false, listChanged: false },
                    prompts: { listChanged: false },
                },
                serverInfo: MCP_SERVER_INFO,
                instructions: [
                    'CashCat is a zero-based personal budgeting app where every penny has a job and unspent budget rolls forward.',
                    'Infer the right tools automatically from natural language; users should never need to name CashCat tools or flags.',
                    'For receipts or purchases: call cashcat_suggest_category first, then call cashcat_create_transaction (using splits[] when splitting a receipt across categories). If the user asks to preview or double-check first, pass dry_run=true before committing.',
                    'For bank statements or multi-row imports: use cashcat_bulk_create_transactions with dry_run=true and skip_duplicates=true to preview first, then commit once confirmed.',
                    'For monthly check-ins or covering overspending: call cashcat_financial_overview and suggest or run cashcat_move_budget to move funds from surplus categories.',
                    'For checking or matching a real bank balance: use cashcat_reconcile_account.',
                    'For transactions waiting for review: query cashcat_get with endpoint="transactions" and needs_review=true, then clear them with cashcat_mark_reviewed.',
                    'For bills, subscriptions, or scheduled income: use cashcat_list_recurring, cashcat_create_recurring, cashcat_update_recurring, and cashcat_process_due_recurring.',
                    'Most tools accept human-readable category_name, account_name, and group_name as well as UUIDs, and amounts are normalized automatically (payments negative, income positive).',
                ].join(' '),
            },
        };
    }

    if (method === 'ping') {
        return { jsonrpc: '2.0', id, result: {} };
    }

    if (method === 'tools/list') {
        const availableTools = MCP_TOOLS
            .filter((t) => hasScope(auth, t.requiredScope))
            .map((t) => ({
                name: t.name,
                description: t.description,
                inputSchema: t.inputSchema,
                annotations: t.annotations,
            }));

        return { jsonrpc: '2.0', id, result: { tools: availableTools } };
    }

    if (method === 'tools/call') {
        const params = isRecord(payload.params) ? payload.params : null;
        const name = params ? asString(params.name) : undefined;
        const toolArgs = params && isRecord(params.arguments) ? params.arguments : {};

        if (!name) {
            return { jsonrpc: '2.0', id, error: { code: -32602, message: 'Missing tool name' } };
        }

        const tool = TOOL_MAP.get(name);
        if (!tool) {
            return { jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown tool: ${name}` } };
        }

        if (!hasScope(auth, tool.requiredScope)) {
            return {
                jsonrpc: '2.0',
                id,
                error: {
                    code: -32003,
                    message: `Insufficient scope: '${name}' requires '${tool.requiredScope}'. Your API key is read-only.`,
                },
            };
        }

        const startedAt = Date.now();
        try {
            const result = await tool.handler(toolArgs, auth);
            trackServerEvent(
                'mcp_tool_called',
                { tool: name, auth_method: auth.authMethod, dry_run: Boolean(toolArgs.dry_run), duration_ms: Date.now() - startedAt },
                '/api/mcp'
            );
            return {
                jsonrpc: '2.0',
                id,
                result: {
                    content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
                    structuredContent: result,
                    isError: false,
                },
            };
        } catch (err) {
            trackServerEvent('mcp_tool_failed', {
                tool: name, dry_run: Boolean(toolArgs.dry_run), duration_ms: Date.now() - startedAt,
                code: err instanceof ServiceError ? err.code : 'unknown',
            }, '/api/mcp');
            const message = err instanceof Error ? err.message : 'Tool execution failed';
            const details = err instanceof ServiceError ? err.details : undefined;
            const errorPayload = {
                error: message,
                ...(err instanceof ServiceError ? { code: err.code } : {}),
                ...(details !== undefined ? { details } : {}),
            };
            return {
                jsonrpc: '2.0',
                id,
                result: {
                    content: [{ type: 'text', text: JSON.stringify(errorPayload, null, 2) }],
                    structuredContent: errorPayload,
                    isError: true,
                },
            };
        }
    }

    if (method === 'resources/list') {
        return { jsonrpc: '2.0', id, result: { resources: MCP_RESOURCES } };
    }

    if (method === 'resources/read') {
        const params = isRecord(payload.params) ? payload.params : {};
        const uri = asString(params.uri);
        if (!uri) {
            return { jsonrpc: '2.0', id, error: { code: -32602, message: 'Missing resource uri' } };
        }
        try {
            const result = await readResource(uri, auth);
            return { jsonrpc: '2.0', id, result };
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Failed to read resource';
            return { jsonrpc: '2.0', id, error: { code: -32002, message } };
        }
    }

    if (method === 'prompts/list') {
        return { jsonrpc: '2.0', id, result: { prompts: MCP_PROMPTS } };
    }

    if (method === 'prompts/get') {
        const params = isRecord(payload.params) ? payload.params : {};
        const name = asString(params.name);
        if (!name) {
            return { jsonrpc: '2.0', id, error: { code: -32602, message: 'Missing prompt name' } };
        }
        const rawArgs = isRecord(params.arguments) ? params.arguments : {};
        const stringArgs: Record<string, string> = {};
        for (const [k, v] of Object.entries(rawArgs)) {
            if (typeof v === 'string') stringArgs[k] = v;
            else if (v !== null && v !== undefined) stringArgs[k] = String(v);
        }
        try {
            const result = buildPromptMessages(name, stringArgs);
            return { jsonrpc: '2.0', id, result };
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Failed to build prompt';
            return { jsonrpc: '2.0', id, error: { code: -32602, message } };
        }
    }

    return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } };
}
