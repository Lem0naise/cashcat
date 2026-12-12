<p align="center">
  <img src="public/logo.png" width="88" alt="">
</p>

# CashCat

**Open-source zero-based budgeting for you and your AI agent.**

Give every penny a job, carry unspent money into next month, and track spending without connecting your bank. Use CashCat on its own or connect an AI assistant you trust through the Model Context Protocol (MCP).

[Try the interactive demo](https://cashcat.app/learn) · [Create a free budget](https://cashcat.app/signup) · [Connect AI](https://cashcat.app/connect) · [Read the docs](https://cashcat.app/docs)

## From a receipt to a balanced budget

You spent £48 at the supermarket. £13 was for cleaning supplies. The rest was groceries. In CashCat you can split the receipt yourself, or ask a connected assistant:

> I spent £48 at the supermarket today. Put £13 in Household and the rest in Groceries. Show me the split before saving.

Check the preview for **£35 in Groceries** and **£13 in Household**. Once saved, both parts count towards the right categories. You can review the purchase alongside the rest of your transactions.

## What you can do

| Task | How CashCat helps |
| --- | --- |
| Plan payday | Assign the money you have to bills, everyday spending and savings. Unspent amounts roll forward. |
| Catch up on statements | Import a CSV, check likely duplicates and spot transfers between your own accounts. |
| Fix a recurring mistake | Correct a category once and optionally apply it to other unreviewed payments from that vendor. Reviewed purchases stay as they were. |
| Track upcoming bills | Schedule recurring transactions, skip an occurrence or post it when due. |
| Check your balances | Compare your records with a statement and preview a balance adjustment. |
| Take your records with you | Export your data as CSV or JSON. |

## Connect an assistant

1. Sign in and open [Connect AI](https://cashcat.app/connect).
2. In a client that supports remote MCP over Streamable HTTP, add `https://cashcat.app/api/mcp`.
3. Review the requested permissions and approve the connection. For a reporting-only integration, create a **read-only API key** instead and use a client that supports bearer authentication.

Try asking:

> Which categories am I close to overspending in this month?

> Preview this statement import. Flag possible duplicates and transfers, and wait for me to approve it.

OAuth grants read and write access. Asking for a preview is an instruction to your assistant. A read-only key enforces the restriction at the server. Only connect clients you trust with your financial data.

[Integration guide](docs/mcp.md) · [MCP reference](https://cashcat.app/docs/mcp) · [REST API](https://cashcat.app/docs/api)

## Free and paid features

**Free** includes zero-based budgeting, up to four accounts, recurring transactions, receipt splits, unlimited imports and exports, and read/write MCP and REST API access.

**CashTiger** adds unlimited accounts and advanced analytics, including the Money Flow diagram. It costs £2.99 monthly or £29.99 yearly. [Compare plans](https://cashcat.app/docs/pro-subscription).

## Development

CashCat uses Next.js, TypeScript, Supabase and TanStack Query. Capacitor packages the mobile apps.

Use Node.js 22 and npm. With a development Supabase project configured as described in [Contributing](CONTRIBUTING.md), run:

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). The repository contains incremental migrations and does not yet include a complete bootstrap schema for an empty Supabase project.

Before opening a pull request, run:

```sh
npx tsc --noEmit
npx vitest run
npm run build
```

## Get involved

[Report an issue](https://github.com/Lem0naise/cashcat/issues) · [Join Discord](https://discord.gg/C9mYnEdAQA) · [Update history](https://cashcat.app/updates)

Use fictional transactions in bug reports. Keep bank statements, account identifiers and credentials private. Follow the [security policy](SECURITY.md) to report a vulnerability.

CashCat is licensed under the [GNU Affero General Public License v3.0](LICENSE).
