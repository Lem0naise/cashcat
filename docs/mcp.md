# CashCat MCP Server (Streamable HTTP v2)

CashCat includes a full read & write **Streamable HTTP MCP** endpoint (`2025-06-18` / `2025-03-26`) at:

- `https://<your-domain>/api/mcp`

**Free for all CashCat users** — connect Claude, ChatGPT, Claude Code, Cursor, OpenCode, or T3 Code directly to your budget.

---

## Authentication

CashCat supports **both** authentication flows automatically:

### 1. OAuth 2.1 Auto-Discovery (Claude.ai, Claude Mobile, ChatGPT)
- Unauthenticated `POST /api/mcp` returns HTTP `401 Unauthorized` with `WWW-Authenticate: Bearer resource_metadata="https://<your-domain>/.well-known/oauth-protected-resource", scope="mcp:read mcp:write"`.
- Protected Resource Metadata (RFC 9728): `/.well-known/oauth-protected-resource`
- Authorization Server Metadata (RFC 8414): `/.well-known/oauth-authorization-server`
- User consent UI: `/oauth/consent`
- **Supabase Dashboard setup (one-time):**
  1. Go to **Authentication → OAuth Server**
  2. Enable **OAuth 2.1 Server**
  3. Enable **Allow Dynamic Client Registration**
  4. Set Authorization Path to `/oauth/consent`

### 2. Scoped Personal API Keys (Claude Code, Cursor, OpenCode, T3 Code, Scripts)
Create a `read` or `read_write` key on `/connect` and pass:

```http
Authorization: Bearer cc_live_...
```

---

## Supported MCP Methods

- `initialize` (negotiates `2025-06-18`, `2025-03-26`, or `2024-11-05`)
- `notifications/initialized` (`202 Accepted`)
- `ping`
- `tools/list` (filtered by token scope, includes MCP `annotations`)
- `tools/call`
- `resources/list`, `resources/read`
- `prompts/list`, `prompts/get`

---

## Available Tools (33 — Full UI Parity)

### Read & Analysis (`mcp:read`)
- `cashcat_financial_overview` — monthly budget health, net worth, overspending, cashflow, recent activity, unreviewed count
- `cashcat_full_context` — full structured bundle across all tables
- `cashcat_get` — flexible filtered queries across `accounts`, `assignments`, `categories`, `categories/budget-left`, `groups`, `transactions`, `transfers`, `recurring`, `vendors`, `vendor_mappings`, `reconciliations`, `settings`, `month_note`
- `cashcat_suggest_category` — smart vendor → category suggestion (saved mappings → history → merchant keyword rules)

### Transactions, Receipts & Splits (`mcp:write`)
- `cashcat_create_transaction` — single or split (`splits[]`) transactions, name or ID resolution, sign normalization, duplicate check, `dry_run`, `idempotency_key`, `needs_review`
- `cashcat_bulk_create_transactions` — batch up to 200 rows with built-in duplicate detection + auto-categorization + `dry_run`
- `cashcat_update_transaction`
- `cashcat_delete_transaction` (`destructiveHint: true`)
- `cashcat_mark_reviewed`

### Recurring & Scheduled Transactions (`mcp:read` / `mcp:write`)
- `cashcat_list_recurring` — list active, paused, or due schedules
- `cashcat_create_recurring` — daily, weekly, biweekly, monthly, quarterly, yearly, or one-time scheduled transactions
- `cashcat_update_recurring` — edit, pause/resume, or `skip_next: true`
- `cashcat_delete_recurring` (`destructiveHint: true`)
- `cashcat_process_due_recurring` — idempotently post due scheduled transactions & advance dates

### Budgeting, Rollovers & Notes (`mcp:write`)
- `cashcat_assign_budget` — absolute `assigned` or relative `delta`
- `cashcat_move_budget` — move funds between categories in a month
- `cashcat_set_month_note`

### Accounts, Transfers & Reconciliation (`mcp:write`)
- `cashcat_create_account`, `cashcat_update_account`, `cashcat_delete_account`
- `cashcat_create_transfer`, `cashcat_update_transfer`, `cashcat_delete_transfer`
- `cashcat_reconcile_account` — compare bank balance vs CashCat balance and record checkpoint

### Categories, Groups, Vendors & Settings (`mcp:write`)
- `cashcat_create_group`, `cashcat_update_group`, `cashcat_delete_group`
- `cashcat_create_category`, `cashcat_update_category`, `cashcat_delete_category`
- `cashcat_manage_vendor`, `cashcat_set_vendor_mapping`
- `cashcat_update_settings`

---

## Built-In Prompts & Resources

- **Prompts:** `log-receipt`, `import-statement`, `monthly-check-in`, `reconcile-bank`, `setup-budget`
- **Resources:** `cashcat://budget/current`, `cashcat://accounts`, `cashcat://categories`, `cashcat://settings`

---

## Quickstart (Claude Code)

```bash
claude mcp add --transport http cashcat https://cashcat.app/api/mcp \
  --header "Authorization: Bearer cc_live_YOUR_API_KEY"
```
