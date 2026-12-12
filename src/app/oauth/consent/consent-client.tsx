'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Logo from '@/app/components/logo';
import { createClient } from '@/app/utils/supabase';
import { trackEvent } from '@/lib/analytics';
import type { OAuthAuthorizationDetails } from '@supabase/supabase-js';

type ConsentState =
    | { status: 'loading' }
    | { status: 'ready'; details: OAuthAuthorizationDetails; userEmail: string }
    | { status: 'submitting'; action: 'approve' | 'deny'; details: OAuthAuthorizationDetails; userEmail: string }
    | { status: 'error'; message: string };

const SCOPE_DESCRIPTIONS: Record<string, { title: string; description: string }> = {
    openid: {
        title: 'Verify your identity',
        description: 'Identify your CashCat account so the AI client connects to your budget.',
    },
    profile: {
        title: 'Basic profile info',
        description: 'View your account display information.',
    },
    email: {
        title: 'Email address',
        description: 'View the email address associated with your CashCat account.',
    },
    offline_access: {
        title: 'Stay connected',
        description: 'Refresh access automatically so you do not have to re-approve on every session.',
    },
    'mcp:read': {
        title: 'Read your budget & transactions',
        description: 'View accounts, balances, categories, groups, assignments, transfers, and transactions.',
    },
    'mcp:write': {
        title: 'Log & update budget data',
        description: 'Add, edit, or delete transactions, transfers, categories, accounts, and monthly budget assignments.',
    },
};

export default function OAuthConsentClient() {
    const searchParams = useSearchParams();
    const router = useRouter();
    const supabase = useMemo(() => createClient(), []);
    const [state, setState] = useState<ConsentState>({ status: 'loading' });

    const authorizationId = searchParams.get('authorization_id');

    useEffect(() => {
        let cancelled = false;

        async function loadAuthorization() {
            if (!authorizationId) {
                setState({
                    status: 'error',
                    message: 'Missing authorization_id parameter. Start the connection again from your AI client.',
                });
                return;
            }

            const { data: { session } } = await supabase.auth.getSession();
            if (cancelled) return;

            if (!session?.user) {
                const currentPath =
                    typeof window !== 'undefined' && window.location.pathname
                        ? window.location.pathname
                        : '/oauth/consent';
                const returnPath = `${currentPath}?authorization_id=${encodeURIComponent(authorizationId)}`;
                router.replace(`/login?redirectTo=${encodeURIComponent(returnPath)}`);
                return;
            }

            try {
                const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
                if (cancelled) return;

                if (error || !data) {
                    setState({
                        status: 'error',
                        message: error?.message || 'This authorization request has expired or is invalid.',
                    });
                    return;
                }

                if (!('authorization_id' in data)) {
                    // Already consented — redirect straight back to the AI client
                    window.location.href = data.redirect_url;
                    return;
                }

                setState({
                    status: 'ready',
                    details: data,
                    userEmail: session.user.email || 'Signed-in user',
                });
            } catch (err) {
                if (cancelled) return;
                setState({
                    status: 'error',
                    message: err instanceof Error ? err.message : 'Unable to load OAuth authorization request.',
                });
            }
        }

        loadAuthorization();
        return () => {
            cancelled = true;
        };
    }, [authorizationId, router, supabase]);

    const handleDecision = async (action: 'approve' | 'deny') => {
        if (state.status !== 'ready' || !authorizationId) return;
        setState({ status: 'submitting', action, details: state.details, userEmail: state.userEmail });

        try {
            const response =
                action === 'approve'
                    ? await supabase.auth.oauth.approveAuthorization(authorizationId, { skipBrowserRedirect: true })
                    : await supabase.auth.oauth.denyAuthorization(authorizationId, { skipBrowserRedirect: true });

            if (response.error || !response.data?.redirect_url) {
                setState({
                    status: 'error',
                    message: response.error?.message || `Failed to ${action} authorization request.`,
                });
                return;
            }

            trackEvent(action === 'approve' ? 'oauth_consent_approved' : 'oauth_consent_denied');
            window.location.href = response.data.redirect_url;
        } catch (err) {
            setState({
                status: 'error',
                message: err instanceof Error ? err.message : `Failed to ${action} authorization request.`,
            });
        }
    };

    const scopes =
        state.status === 'ready' || state.status === 'submitting'
            ? (state.details.scope || '')
                .split(/\s+/)
                .map((s) => s.trim())
                .filter(Boolean)
            : [];

    const effectiveScopes = scopes.length > 0 ? scopes : ['profile', 'email', 'offline_access'];
    const includesExplicitMcpScope = effectiveScopes.includes('mcp:read') || effectiveScopes.includes('mcp:write');
    const displayScopes = includesExplicitMcpScope
        ? effectiveScopes
        : [...effectiveScopes, 'mcp:read', 'mcp:write'];

    return (
        <div className="min-h-screen bg-background text-white flex flex-col items-center justify-center p-4 font-[family-name:var(--font-suse)]">
            <div className="w-full max-w-md">
                <div className="flex justify-center mb-6">
                    <div className="w-36">
                        <Logo />
                    </div>
                </div>

                <div className="glass-card-blue p-6 sm:p-8 rounded-2xl border border-white/10 shadow-2xl">
                    {state.status === 'loading' && (
                        <div className="py-10 text-center space-y-3">
                            <div className="w-8 h-8 border-2 border-green border-t-transparent rounded-full animate-spin mx-auto" />
                            <p className="text-white/70 text-sm">Verifying authorization request…</p>
                        </div>
                    )}

                    {state.status === 'error' && (
                        <div className="space-y-4 text-center">
                            <div className="w-12 h-12 rounded-full bg-red-500/15 border border-red-500/30 flex items-center justify-center mx-auto text-red-400">
                                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <circle cx="12" cy="12" r="10" />
                                    <line x1="12" y1="8" x2="12" y2="12" />
                                    <line x1="12" y1="16" x2="12.01" y2="16" />
                                </svg>
                            </div>
                            <h1 className="text-xl font-bold">Connection Could Not Be Completed</h1>
                            <p className="text-sm text-white/70">{state.message}</p>
                            <div className="pt-2 flex flex-col gap-2">
                                <Link
                                    href="/connect"
                                    className="w-full py-2.5 px-4 rounded-xl bg-green text-black font-bold text-sm hover:bg-green-dark transition-colors text-center"
                                >
                                    Go to Connect AI
                                </Link>
                                <Link
                                    href="/budget"
                                    className="w-full py-2.5 px-4 rounded-xl bg-white/5 text-white/80 font-medium text-sm hover:bg-white/10 transition-colors text-center border border-white/10"
                                >
                                    Back to Budget
                                </Link>
                            </div>
                        </div>
                    )}

                    {(state.status === 'ready' || state.status === 'submitting') && (
                        <div className="space-y-6">
                            <div className="text-center space-y-2">
                                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-green/15 border border-green/30 text-green text-xs font-bold uppercase tracking-wider">
                                    MCP OAuth 2.1
                                </span>
                                <h1 className="text-2xl font-bold">
                                    Connect{' '}
                                    <span className="text-green">
                                        {state.details.client?.name || 'AI Client'}
                                    </span>
                                </h1>
                                <p className="text-sm text-white/65">
                                    This client wants access to your CashCat budget as{' '}
                                    <span className="text-white font-medium">{state.userEmail}</span>.
                                </p>
                            </div>

                            {state.details.redirect_uri && (
                                <div className="bg-black/30 rounded-xl p-3 border border-white/10 text-xs text-white/60 break-all">
                                    <span className="text-white/40 uppercase tracking-wider font-semibold block mb-1">
                                        Redirect destination
                                    </span>
                                    <span className="font-mono text-white/80">{state.details.redirect_uri}</span>
                                </div>
                            )}

                            <div className="space-y-3">
                                <h2 className="text-xs font-bold uppercase tracking-wider text-white/50">
                                    Permissions Requested
                                </h2>
                                <ul className="space-y-2.5">
                                    {displayScopes.map((scope) => {
                                        const info = SCOPE_DESCRIPTIONS[scope] || {
                                            title: scope,
                                            description: 'Requested OAuth scope.',
                                        };
                                        return (
                                            <li
                                                key={scope}
                                                className="flex items-start gap-3 p-3 rounded-xl bg-white/[.04] border border-white/10"
                                            >
                                                <span className="mt-0.5 w-5 h-5 rounded-full bg-green/20 border border-green/40 text-green flex items-center justify-center shrink-0">
                                                    <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                                                        <path
                                                            d="M2 6l3 3 5-5"
                                                            stroke="currentColor"
                                                            strokeWidth="2"
                                                            strokeLinecap="round"
                                                            strokeLinejoin="round"
                                                        />
                                                    </svg>
                                                </span>
                                                <div>
                                                    <div className="text-sm font-semibold text-white">{info.title}</div>
                                                    <div className="text-xs text-white/60">{info.description}</div>
                                                </div>
                                            </li>
                                        );
                                    })}
                                </ul>
                            </div>

                            <div className="flex flex-col sm:flex-row gap-3 pt-2">
                                <button
                                    type="button"
                                    disabled={state.status === 'submitting'}
                                    onClick={() => handleDecision('deny')}
                                    className="flex-1 py-3 px-4 rounded-xl bg-white/5 hover:bg-white/10 text-white/80 font-semibold text-sm border border-white/10 transition-colors disabled:opacity-50"
                                >
                                    {state.status === 'submitting' && state.action === 'deny' ? 'Denying…' : 'Deny'}
                                </button>
                                <button
                                    type="button"
                                    disabled={state.status === 'submitting'}
                                    onClick={() => handleDecision('approve')}
                                    className="flex-1 py-3 px-4 rounded-xl bg-green hover:bg-green-dark text-black font-bold text-sm transition-colors disabled:opacity-50 shadow-[0_0_20px_rgba(132,214,132,0.25)]"
                                >
                                    {state.status === 'submitting' && state.action === 'approve'
                                        ? 'Approving…'
                                        : 'Allow Access'}
                                </button>
                            </div>

                            <p className="text-xs text-white/40 text-center">
                                You can revoke this connection anytime from your{' '}
                                <Link href="/connect" className="text-green hover:underline">
                                    Connect AI
                                </Link>{' '}
                                settings.
                            </p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
