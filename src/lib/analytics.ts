/**
 * Privacy-first analytics powered by self-hosted Umami.
 * Zero cookies, zero third-party trackers, zero PII (never pass emails, amounts, or vendor names).
 */

export type AnalyticsPayload = Record<string, string | number | boolean | null | undefined>;

declare global {
    interface Window {
        umami?: {
            track: (
                eventNameOrPayload?: string | Record<string, unknown>,
                data?: Record<string, unknown>
            ) => void;
        };
    }
}

function sanitizePayload(data?: AnalyticsPayload): Record<string, string | number | boolean> | undefined {
    if (!data) return undefined;
    const clean: Record<string, string | number | boolean> = {};
    for (const [key, value] of Object.entries(data)) {
        if (value === null || value === undefined) continue;
        if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
            clean[key] = value;
        }
    }
    return Object.keys(clean).length > 0 ? clean : undefined;
}

/**
 * Client-side Umami custom event tracker.
 * Safe in SSR, offline mode, ad-blocked browsers, and Capacitor native apps.
 */
export function trackEvent(eventName: string, data?: AnalyticsPayload): void {
    if (typeof window === 'undefined') return;
    try {
        const umami = window.umami;
        if (!umami || typeof umami.track !== 'function') return;
        const clean = sanitizePayload(data);
        if (clean) {
            umami.track(eventName, clean);
        } else {
            umami.track(eventName);
        }
    } catch {
        // Analytics must never interrupt user interactions
    }
}

/**
 * Server-side fire-and-forget Umami event tracker (e.g. MCP tool usage,
 * mobile Apple Pay/Android auto-log hits, billing webhooks).
 * Uses Umami's standard POST /api/send endpoint with a short timeout and zero PII.
 */
export function trackServerEvent(
    eventName: string,
    data?: AnalyticsPayload,
    urlPath = '/'
): void {
    const websiteId = process.env.UMAMI_WEBSITE_ID || process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID;
    const scriptUrl = process.env.UMAMI_SCRIPT_URL || process.env.NEXT_PUBLIC_UMAMI_SCRIPT_URL;
    if (!websiteId || !scriptUrl) return;

    let endpoint: string;
    let hostname: string;
    try {
        const parsedScript = new URL(scriptUrl);
        endpoint = `${parsedScript.origin}/api/send`;
        const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://cashcat.app';
        hostname = new URL(appUrl).hostname;
    } catch {
        return;
    }

    const clean = sanitizePayload(data);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);

    fetch(endpoint, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'User-Agent': 'Mozilla/5.0 (compatible; CashCatServer/1.0)',
        },
        body: JSON.stringify({
            type: 'event',
            payload: {
                website: websiteId,
                hostname,
                url: urlPath,
                name: eventName,
                ...(clean ? { data: clean } : {}),
            },
        }),
        signal: controller.signal,
    })
        .catch(() => {
            // Silently ignore analytics network errors
        })
        .finally(() => {
            clearTimeout(timer);
        });
}
