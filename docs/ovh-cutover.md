# CashCat production cutover

## Stop conditions from the 12 December 2026 rehearsal

The origin still runs c42f091 on the HTTP staging hostname. Neither production hostname passes TLS verification at 198.244.233.131. The production Stripe secrets and cashtiger_subscriptions table are missing. Cloudflare confirms the zone is active, but the available credentials return 403 for record, SSL mode and certificate reads. Do not change production DNS until all preflight checks pass.

## Release gates

1. Review dependency advisories, especially Next.js and expr-eval. Resolve applicable production issues and document any accepted exceptions. Include all release files in the candidate commit, exclude local tooling and secrets, verify against current origin/main and rerun Node 22 clean install, typecheck, tests, standalone build and container health checks on that exact SHA. Verify whether merging triggers a Vercel production build. Keep the known-good Vercel deployment available for rollback.
2. Confirm a restorable Supabase backup. Apply the additive CashTiger migration once. Verify the review RPC, subscription grants and RLS. Follow [Stripe setup](stripe.md) and validate in an isolated sandbox. Never forward live Stripe events to a test database. Preserve existing subscriptions and webhooks.
3. Rotate exposed credentials, secure dashboard access, schedule the pending OVH reboot and verify services recover. Set the app origin to https://cashcat.app. Set an HTTPS analytics URL with a valid certificate or omit analytics until ready. Set runtime secrets separately from public build arguments. Deploy the approved image to Coolify with production host routing and a permanent www redirect preserving path and query. Keep the previous image available.
4. Check Cloudflare zone permissions, export current records and settings including proxy flags, TTL, redirects, cache rules, SSL mode and edge certificate coverage. Check for conflicting A, AAAA and CNAME records. Leave unrelated records, especially mail and verification records, intact. Provision a certificate covering both production names before the switch, using DNS validation or a Cloudflare Origin CA certificate. Use Full (strict) and verify impact on any other proxied hosts first.
5. Test the origin directly using the production hostname for TLS and HTTP. Use the Origin CA trust chain if applicable. Never bypass verification. Require 200 for health, discovery and consent pages, a 401 challenge for unauthenticated MCP POST, and the expected www redirect. Verify no HTTP staging URLs in discovery or analytics. Test a proxied canary hostname before changing either public record. Check login, account filtering, mixed transaction pagination, review, OAuth and read-only MCP with a test account. Ensure authentication, MCP, webhooks and private data are never cached or blocked by browser challenges.

## DNS and rollback

Re-read the authoritative records immediately before making any edits. The rehearsal found apex A 76.76.21.21 and www CNAME cname.vercel-dns.com, both TTL 300. Confirm the original proxy flags through the dashboard or API. Use the fresh export as the rollback source.

1. Move www first to a proxied A at 198.244.233.131. Verify HTTPS, Cloudflare headers, redirect destination and path preservation while the apex still serves Vercel.
2. Change the apex to a proxied A at 198.244.233.131. Verify both authoritative nameservers and independent resolvers return Cloudflare addresses. Verify origin traffic in Coolify and repeat the application checks through Cloudflare. Confirm signed Stripe delivery and a full OAuth round trip. Keep Vercel operational while caches expire.
3. Monitor errors, TLS, sign-in, MCP and webhook delivery immediately and again after 5, 15 and 60 minutes. If a gate fails, stop. Restore the exact previous records, proxy settings and any changed zone settings. If the apex moved, restore it first. Verify the known-good Vercel deployment and www redirect. Keep the additive database changes and reconcile any queued Stripe events before retrying.

References: [Cloudflare Full (strict)](https://developers.cloudflare.com/ssl/origin-configuration/ssl-modes/full-strict/) and [proxy status](https://developers.cloudflare.com/dns/proxy-status/).
