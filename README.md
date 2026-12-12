# [CashCat — Zero-Based Budgeting for Humans & Their AI Agents](https://cashcat.app)

**CashCat** is an open-source, **MCP-first** zero-based budgeting app built for people who want total control over their money.

Banks locked down Open Banking for indie developers—so we built a **free, full read & write Streamable HTTP MCP server** (`https://cashcat.app/api/mcp`) with **OAuth 2.1 auto-discovery** instead. Snap a photo of a receipt in Claude Mobile, drop a bank statement PDF into ChatGPT, or run monthly check-ins from Cursor / OpenCode / T3 Code—with zero bank logins and full control.

---

## Features

* **Free Read & Write MCP Server (28 Tools — Full UI Parity):**
  * **OAuth 2.1 Auto-Discovery** (`/.well-known/oauth-protected-resource` + `/oauth/consent`) for one-click connections in Claude & ChatGPT
  * **Scoped Personal API Keys** (`read` vs `read_write`) for Claude Code, Cursor, OpenCode, T3 Code, and scripts
  * **Receipt & Statement Workflows:** auto-categorization (`cashcat_suggest_category`), batch imports with built-in duplicate detection (`cashcat_bulk_create_transactions`), `dry_run` previews, `idempotency_key`, and a 1-tap **Needs Review** queue in the UI
  * **Complete Budget Control:** transactions, transfers, budget assignments & moves, accounts, groups, categories, vendors, vendor rules, bank reconciliations, monthly notes, and settings
* **Zero-Based Budgeting Engine:** give every penny a job, automatic unspent rollover, auto-cascading edits across months
* **Multi-Account Tracking, Transfers & Reconciliation**
* **Rich Analytics & CSV/JSON Export:** net worth, spending breakdowns, and Money Flow Sankey diagrams
* **Web, PWA & Capacitor Mobile Shell**

---

## Quickstart: Connect Your AI Agent

1. Sign up free at [cashcat.app](https://cashcat.app) and open **Connect AI** (`/connect`).
2. **Claude / ChatGPT (OAuth 2.1):** Add `https://cashcat.app/api/mcp` as a custom MCP connector and click **Allow Access**.
3. **Claude Code / CLI:**
   ```bash
   claude mcp add --transport http cashcat https://cashcat.app/api/mcp \
     --header "Authorization: Bearer cc_live_YOUR_API_KEY"
   ```
4. Full MCP docs, tool reference, and prompt templates: [docs/mcp.md](docs/mcp.md) (or `/docs/mcp` on the web).

---

## Philosophy

* **Every penny has a purpose** — assign all income into categories with clear intention
* **Money you don't spend rolls forward** — seamlessly carry unspent amounts into future months
* **Bring Your Own Agent** — no forced website chatbot, no selling your data, no bank passwords required
* **Open Source (AGPL-3.0)** — inspect it, self-host it, or contribute

---

## Contributing

Pull requests, issues, and MCP tool suggestions are welcome!

* [Join our Discord server](https://discord.gg/C9mYnEdAQA)
* Report bugs or request features via GitHub Issues

---

## License

This project is licensed under AGPL 3.0. See the [LICENSE](LICENSE) file for details.
