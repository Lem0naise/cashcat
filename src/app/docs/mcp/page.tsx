import Link from 'next/link';

export const metadata = {
    title: 'Connect Your AI Agent (MCP) | CashCat Documentation',
    description:
        'Connect Claude, ChatGPT, Cursor, OpenCode, or T3 Code to CashCat via our free Streamable HTTP MCP server with OAuth 2.1 discovery and full read/write budget control.',
};

const TOOL_CATEGORIES = [
    {
        title: 'Overview & Queries (Read)',
        items: [
            { name: 'cashcat_financial_overview', desc: 'Monthly snapshot: net worth, accounts (with latest_transaction_date and transaction_count), budget totals, overspending, cashflow, recent activity, and unreviewed count.' },
            { name: 'cashcat_full_context', desc: 'Complete multi-table bundle for deep monthly/annual reviews.' },
            { name: 'cashcat_get', desc: 'Flexible query across accounts, categories, budget-left, groups, assignments, transactions, transfers, recurring, vendors, mappings, reconciliations, settings, and notes (consistently returns a normalized data key).' },
            { name: 'cashcat_suggest_category', desc: 'Smart category matching for receipts/vendors using saved rules, history, and merchant rules.' },
        ],
    },
    {
        title: 'Transactions, Receipts & Splits (Write)',
        items: [
            { name: 'cashcat_create_transaction', desc: 'Log a single or split receipt transaction (pass splits[] for multi-category receipts). Auto-normalizes sign, checks duplicates, supports dry_run & idempotency_key.' },
            { name: 'cashcat_bulk_create_transactions', desc: 'Batch import up to 1,000 transactions (full-year CSVs/statements/PDFs) with ±3-day settlement duplicate detection, uncategorized review fallback, internal transfer detection, idempotency_key retry safety, and dry_run preview.' },
            { name: 'cashcat_update_transaction', desc: 'Edit date, amount, vendor, description, category, account, or needs_review.' },
            { name: 'cashcat_delete_transaction', desc: 'Permanently delete a transaction (marked destructive for client confirmation).' },
            { name: 'cashcat_mark_reviewed', desc: 'Clear the needs_review flag on specific or all MCP-logged transactions.' },
        ],
    },
    {
        title: 'Recurring & Scheduled Transactions (Read & Write)',
        items: [
            { name: 'cashcat_list_recurring', desc: 'List all active, paused, or due scheduled/recurring rules (rent, salary, subscriptions).' },
            { name: 'cashcat_create_recurring', desc: 'Schedule daily, weekly, biweekly, monthly, quarterly, yearly, or one-time future transactions.' },
            { name: 'cashcat_update_recurring', desc: 'Edit, pause/resume, or skip the next occurrence (skip_next: true).' },
            { name: 'cashcat_delete_recurring', desc: 'Remove a recurring schedule without deleting past posted transactions.' },
            { name: 'cashcat_process_due_recurring', desc: 'Idempotently post all due scheduled transactions up to a given date.' },
        ],
    },
    {
        title: 'Budgeting & Rollovers (Write)',
        items: [
            { name: 'cashcat_assign_budget', desc: 'Set an absolute assigned amount or apply a relative delta to a category for any month.' },
            { name: 'cashcat_move_budget', desc: 'Move money between two categories within a month to cover overspending.' },
            { name: 'cashcat_set_month_note', desc: 'Set or clear the monthly budget reminder note.' },
        ],
    },
    {
        title: 'Accounts, Transfers & Reconciliation (Write)',
        items: [
            { name: 'cashcat_create_account / update / delete', desc: 'Create accounts (with optional starting balance), rename, set default, or archive.' },
            { name: 'cashcat_create_transfer / update / delete', desc: 'Record, edit, or delete transfers between accounts by name or ID.' },
            { name: 'cashcat_reconcile_account', desc: 'Compare real bank balance vs CashCat balance, report discrepancy, optionally post a balance adjustment (create_adjustment: true, great for investment accounts), and log a checkpoint.' },
        ],
    },
    {
        title: 'Groups, Categories, Vendors & Settings (Write)',
        items: [
            { name: 'cashcat_create_group / update / delete', desc: 'Organize budget groups.' },
            { name: 'cashcat_create_category / update / delete', desc: 'Create or edit categories, monthly goals, goal types, rollover settings, and timeframes. Archive or restore with update_category (archived: true/false); delete_category archives categories with history by default via archive_if_in_use.' },
            { name: 'cashcat_manage_vendor & cashcat_set_vendor_mapping', desc: 'Manage vendors and save persistent vendor → category auto-categorization rules.' },
            { name: 'cashcat_update_settings', desc: 'Update preferred currency and default landing page.' },
        ],
    },
];

export default function McpDocsPage() {
    return (
        <article className="max-w-4xl mx-auto py-8 font-[family-name:var(--font-suse)] space-y-12">
            <div>
                <Link href="/docs" className="text-sm text-white/50 hover:text-white transition-colors">
                    &larr; Back to Docs
                </Link>
                <div className="flex items-center gap-2 mt-4 mb-3">
                    <span className="px-2.5 py-0.5 rounded-full bg-green text-black text-xs font-black uppercase tracking-wider">
                        Free · Streamable HTTP
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-white/10 text-white/80 text-xs font-semibold">
                        OAuth 2.1 + Scoped Keys
                    </span>
                </div>
                <h1 className="text-4xl font-black mb-3">Connect Your AI Agent (MCP)</h1>
                <p className="text-lg sm:text-xl text-white/70 leading-relaxed">
                    CashCat ships a full read &amp; write <strong>Model Context Protocol (MCP)</strong> server at{' '}
                    <code className="text-green break-all">https://cashcat.app/api/mcp</code>, completely free for every user.
                    Snap receipts, parse bank statements, and manage your entire zero-based budget using your own AI client.
                </p>
                <div className="mt-6 flex flex-wrap gap-3">
                    <Link
                        href="/connect"
                        className="px-5 py-2.5 rounded-xl bg-green text-black font-bold text-sm hover:bg-green-dark transition-colors"
                    >
                        Open Connect AI in App &rarr;
                    </Link>
                    <Link
                        href="/docs/api"
                        className="px-5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white text-sm font-medium transition-colors"
                    >
                        REST API Reference
                    </Link>
                </div>
            </div>

            <section className="space-y-4">
                <h2 className="text-2xl font-bold text-green">Option 1: One-Click OAuth 2.1 (Claude &amp; ChatGPT)</h2>
                <p className="text-white/75 leading-relaxed">
                    CashCat publishes standard <strong>RFC 9728 Protected Resource Metadata</strong> at{' '}
                    <code>/.well-known/oauth-protected-resource</code> with Dynamic Client Registration and PKCE.
                    Remote connectors authenticate automatically with zero manual keys:
                </p>
                <ol className="list-decimal ml-6 space-y-2 text-white/80">
                    <li>Open <strong>Claude.ai / Claude Mobile</strong> (Settings &rarr; Connectors &rarr; Add custom connector) or <strong>ChatGPT</strong> MCP settings.</li>
                    <li>Enter the remote MCP URL: <code className="text-green">https://cashcat.app/api/mcp</code>.</li>
                    <li>Sign in to CashCat when prompted and click <strong>Allow Access</strong> on the consent screen.</li>
                    <li>You can view and revoke connected OAuth apps anytime from <Link href="/connect" className="text-green hover:underline">/connect</Link>.</li>
                </ol>
            </section>

            <section className="space-y-4">
                <h2 className="text-2xl font-bold text-green">Option 2: Scoped API Key (Claude Code, Cursor, OpenCode, T3 Code)</h2>
                <p className="text-white/75 leading-relaxed">
                    Create a personal API key on <Link href="/connect" className="text-green hover:underline">/connect</Link>.
                    Choose <strong>Read &amp; Write</strong> for full receipt/budgeting automation, or <strong>Read Only</strong> for pure financial Q&amp;A.
                </p>

                <div>
                    <h3 className="text-sm font-bold uppercase tracking-wider text-white/50 mb-2">Claude Code (CLI)</h3>
                    <pre className="bg-black/40 p-4 rounded-xl border border-white/10 overflow-x-auto text-sm text-white/85 font-mono">
{`claude mcp add --transport http cashcat https://cashcat.app/api/mcp \\
  --header "Authorization: Bearer cc_live_YOUR_API_KEY"`}
                    </pre>
                </div>

                <div>
                    <h3 className="text-sm font-bold uppercase tracking-wider text-white/50 mb-2">Cursor / OpenCode / Generic MCP JSON</h3>
                    <pre className="bg-black/40 p-4 rounded-xl border border-white/10 overflow-x-auto text-sm text-white/85 font-mono">
{`{
  "mcpServers": {
    "cashcat": {
      "type": "http",
      "url": "https://cashcat.app/api/mcp",
      "headers": {
        "Authorization": "Bearer cc_live_YOUR_API_KEY"
      }
    }
  }
}`}
                    </pre>
                </div>
            </section>

            <section className="space-y-5">
                <h2 className="text-2xl font-bold text-green">All 33 Supported Tools</h2>
                <p className="text-white/75">
                    Every tool accepts human-readable names (<code>category_name</code>, <code>account_name</code>, <code>group_name</code>)
                    as well as UUIDs, and mutating tools support <code>dry_run: true</code> previews and MCP safety annotations.
                </p>

                <div className="space-y-4">
                    {TOOL_CATEGORIES.map((cat) => (
                        <div key={cat.title} className="glass-card-blue p-5 rounded-xl border border-white/10 space-y-3">
                            <h3 className="text-lg font-bold text-white">{cat.title}</h3>
                            <ul className="space-y-2.5 text-sm">
                                {cat.items.map((item) => (
                                    <li key={item.name} className="text-white/75">
                                        <code className="text-green font-mono font-semibold">{item.name}</code>: {item.desc}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ))}
                </div>
            </section>

            <section className="space-y-4">
                <h2 className="text-2xl font-bold text-green">Built-In Prompts &amp; Resources</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                    <div className="p-4 rounded-xl bg-white/[.03] border border-white/10 space-y-2">
                        <h3 className="font-bold text-white">MCP Prompts</h3>
                        <ul className="space-y-1.5 text-white/75 font-mono text-xs">
                            <li><span className="text-green">log-receipt</span>: extract, categorize, dedupe &amp; log a receipt</li>
                            <li><span className="text-green">import-statement</span>: batch import PDF/screenshot statements</li>
                            <li><span className="text-green">monthly-check-in</span>: audit budget &amp; cover overspending</li>
                            <li><span className="text-green">reconcile-bank</span>: compare bank app balance vs CashCat</li>
                            <li><span className="text-green">setup-budget</span>: build a zero-based budget from scratch</li>
                        </ul>
                    </div>
                    <div className="p-4 rounded-xl bg-white/[.03] border border-white/10 space-y-2">
                        <h3 className="font-bold text-white">Live MCP Resources</h3>
                        <ul className="space-y-1.5 text-white/75 font-mono text-xs">
                            <li><span className="text-green">cashcat://budget/current</span>: current month overview</li>
                            <li><span className="text-green">cashcat://accounts</span>: accounts &amp; current balances</li>
                            <li><span className="text-green">cashcat://categories</span>: groups &amp; categories</li>
                            <li><span className="text-green">cashcat://settings</span>: currency &amp; preferences</li>
                        </ul>
                    </div>
                </div>
            </section>

            <section id="mobile-automations" className="space-y-4">
                <h2 className="text-2xl font-bold text-green">Option 3: Real-Time Mobile Auto-Log (Apple Pay &amp; Android)</h2>
                <p className="text-white/75 leading-relaxed">
                    <code>POST /api/v1/transactions</code> accepts Apple Pay Shortcut fields (<code>merchant</code>, <code>amount</code>, <code>card</code>, <code>date</code>)
                    and raw Android bank push notifications (<code>notification_text</code>, <code>notification_title</code>), automatically stripping currency symbols,
                    matching categories &amp; accounts, and flagging entries for quick review.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-4 rounded-xl bg-white/[.03] border border-white/10 space-y-2 text-sm">
                        <h3 className="font-bold text-white">iOS Apple Pay (60s Shortcut)</h3>
                        <ol className="list-decimal ml-4 space-y-1 text-xs text-white/75">
                            <li>Shortcuts &rarr; Automation &rarr; <strong>+</strong> &rarr; <strong>Transaction (Wallet)</strong> &rarr; <strong>Run Immediately</strong>.</li>
                            <li>Build a Dictionary with <code>merchant</code>, <code>amount</code>, <code>card</code>, <code>date</code>.</li>
                            <li>POST JSON to <code>https://cashcat.app/api/v1/transactions</code> with header <code>Authorization: Bearer cc_live_...</code>.</li>
                        </ol>
                    </div>
                    <div className="p-4 rounded-xl bg-white/[.03] border border-white/10 space-y-2 text-sm">
                        <h3 className="font-bold text-white">Android (Monzo / Starling / Chase via MacroDroid)</h3>
                        <ol className="list-decimal ml-4 space-y-1 text-xs text-white/75">
                            <li>Trigger: <strong>Notification Received</strong> from Monzo / Starling / Chase / Revolut.</li>
                            <li>Action: <strong>HTTP POST</strong> <code>https://cashcat.app/api/v1/transactions</code> with your Bearer API key.</li>
                            <li>Body: <code>{`{"notification_text": "{notification_text}", "notification_title": "{notification_title}", "account_name": "Monzo"}`}</code>.</li>
                        </ol>
                    </div>
                </div>

                <details className="p-4 rounded-xl bg-white/[.03] border border-white/10">
                    <summary className="cursor-pointer font-semibold text-sm text-white">
                        Advanced: Direct Monzo / Starling Bank Webhook Relay (Cloudflare Worker)
                    </summary>
                    <pre className="mt-3 bg-black/50 p-3.5 rounded-lg border border-white/10 overflow-x-auto text-xs text-white/80 font-mono">
{`// Deploy free on Cloudflare Workers, register URL in Monzo or Starling Developer Portal
export default {
  async fetch(request, env) {
    if (request.method !== 'POST') return new Response('OK');
    const event = await request.json();
    // Monzo (event.type === 'transaction.created') or Starling (event.content)
    const isMonzo = Boolean(event?.data?.amount !== undefined);
    const minorAmount = isMonzo ? Math.abs(event.data.amount) : Math.abs(event?.content?.amount?.minorUnits ?? 0);
    if (!minorAmount) return new Response('Ignored');
    const vendor = isMonzo
      ? (event.data.merchant?.name || event.data.description || 'Monzo')
      : (event.content?.counterPartyName || event.content?.reference || 'Starling');
    const isIncome = isMonzo ? event.data.amount > 0 : event?.content?.direction === 'IN';
    await fetch('https://cashcat.app/api/v1/transactions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.CASHCAT_API_KEY },
      body: JSON.stringify({
        amount: minorAmount / 100,
        vendor,
        type: isIncome ? 'income' : 'payment',
        account_name: isMonzo ? 'Monzo' : 'Starling',
        source: 'shortcut',
        idempotency_key: event?.data?.id || event?.webhookEventUid || undefined,
      }),
    });
    return new Response('Logged');
  }
};`}
                    </pre>
                </details>
            </section>

            <section className="p-5 rounded-xl bg-green/10 border border-green/25 space-y-2">
                <h2 className="text-lg font-bold text-green">Safety &amp; Control</h2>
                <ul className="list-disc ml-5 space-y-1.5 text-sm text-white/80">
                    <li>Transactions created via MCP are tagged with an <code>MCP</code> badge and flagged for quick review in your Transactions tab.</li>
                    <li>Duplicate detection automatically checks nearby dates, amounts, and normalized vendor names before inserting.</li>
                    <li>Destructive tools (deletes) are marked with MCP <code>destructiveHint: true</code> so AI clients prompt for confirmation.</li>
                    <li>Read-only API keys cannot invoke any write tools (enforced server-side).</li>
                </ul>
            </section>
        </article>
    );
}
