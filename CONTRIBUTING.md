# Contributing to CashCat

Thanks for considering contributing to **CashCat**! Bug reports, MCP tool improvements, CSV presets, UI polish, documentation, and translations are all very welcome.

## Ways to Contribute

* **Join Discord:** [discord.gg/C9mYnEdAQA](https://discord.gg/C9mYnEdAQA) — say hi and share what you're working on.
* **Open an Issue:** Report bugs, request MCP tools, or suggest features via GitHub Issues.
* **Submit a Pull Request:** Fork the repo, create a focused branch, and open a PR against `main`.

---

## Local Development Setup

### Prerequisites
* **Node.js 22+** (`npm`)
* A free [Supabase](https://supabase.com) project (for auth & Postgres)

### Getting Started

```bash
git clone https://github.com/Lem0naise/cashcat.git
cd cashcat
npm ci
```

Create a `.env.local` file in the project root:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
```

Use a development database with the existing CashCat schema. The files in `supabase/migrations/` are incremental and expect core tables such as `transactions` and `accounts` to exist. Apply any outstanding migrations in order, then start the dev server:

```bash
npm run dev
```

---

## Checks Before Opening a PR

Please make sure all checks pass locally (these also run in GitHub Actions CI):

```bash
npx tsc --noEmit
npx vitest run
npm run build
```

### Important Architecture Notes
* **Capacitor mobile builds:** CashCat ships to Web, Android, and iOS from a single codebase. Any new Server Actions or server-only components imported into client pages must remain compatible with `scripts/build-mobile.js` (`CAPACITOR_BUILD=true`).
* **MCP & REST parity:** Core domain logic belongs in `src/lib/cashcat-service/` so both `/api/mcp` and `/api/v1/*` stay consistent and unit-testable.
* **No secrets:** Never commit `.env.local`, API keys, or real financial exports.

---

## Licensing & Contributor Agreement

CashCat is licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)** — see [LICENSE](LICENSE).

By submitting a Pull Request or other contribution to this repository, you agree that:

1. Your contribution is your original work and you have the right to submit it.
2. You license your contribution under the **AGPL-3.0**, **and** you grant the CashCat maintainers (Indigo Nolan and Joshua Wilcox) a perpetual, worldwide, non-exclusive, royalty-free license to use, modify, redistribute, and sublicense your contribution as part of CashCat — including distribution via the Apple App Store, Google Play Store, and hosted CashCat services.

*(This inbound grant ensures we can legally publish official iOS and Android builds alongside our AGPL-3.0 open-source web release while keeping the source open.)*

---

## Contact

Questions or need help getting set up? Reach out on [Discord](https://discord.gg/C9mYnEdAQA) or email **cashcat@indigo.spot**.
