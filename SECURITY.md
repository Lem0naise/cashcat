# Security Policy

CashCat handles personal financial data, OAuth 2.1 tokens, and scoped API keys. We take security reports seriously and appreciate responsible disclosure.

## Supported Versions

Only the latest release on the `main` branch (deployed at `https://cashcat.app`) receives active security fixes.

## Reporting a Vulnerability

**Please do NOT open a public GitHub issue for security vulnerabilities.**

Instead, email us directly at:

* **cashcat@indigo.spot**

Please include:
1. A clear description of the vulnerability and its potential impact.
2. Step-by-step reproduction instructions or a minimal proof of concept.
3. Affected endpoints, files, or flows (e.g. `/api/mcp`, `/oauth/consent`, `/api/v1/*`, Supabase RLS, webhooks).

### What to Expect
* We aim to acknowledge reports within **48 hours**.
* We will keep you updated as we investigate and prepare a fix.
* Once fixed, we are happy to credit you in the changelog/release notes if you'd like.

## Security Architecture Highlights

* **Data Isolation:** All user tables enforce Supabase Row Level Security (`auth.uid() = user_id`), and server-side API/MCP routes scope every query to the authenticated `userId`.
* **API Keys:** Personal keys (`cc_live_...`) are stored exclusively as SHA-256 hashes (`api_keys.key_hash`) and support `read` vs `read_write` scopes.
* **OAuth 2.1:** Remote MCP connections use PKCE (S256), explicit user consent at `/oauth/consent`, and revocable grants.
* **Webhooks:** Billing webhooks verify HMAC-SHA256 signatures using constant-time comparison (`crypto.timingSafeEqual`).
