'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import toast, { Toaster } from 'react-hot-toast';
import { Capacitor } from '@capacitor/core';
import type { OAuthGrant } from '@supabase/supabase-js';
import Navbar from '@/app/components/navbar';
import Sidebar from '@/app/components/sidebar';
import MobileNav from '@/app/components/mobileNav';
import ProtectedRoute from '@/app/components/protected-route';
import { createClient } from '@/app/utils/supabase';
import { copyToClipboard } from '@/lib/clipboard';
import { trackEvent } from '@/lib/analytics';

const EXAMPLE_PROMPTS = [
    {
        title: 'Log a Split Receipt Photo',
        badge: 'Receipts',
        prompt: "Here's a photo of my supermarket receipt. Split the food items into Groceries and the toiletries into Household, show me a preview first, then log it to CashCat.",
    },
    {
        title: 'Set Up Recurring Bills',
        badge: 'Scheduled',
        prompt: 'Create monthly recurring transactions in CashCat for my £850 Rent on the 1st, £10.99 Spotify on the 14th, and £2,600 Salary income on the 28th.',
    },
    {
        title: 'Import a Bank Statement',
        badge: 'Statements',
        prompt: 'Read the transactions from this bank statement PDF or screenshot. Show me a preview first and skip any duplicates before importing them into CashCat.',
    },
    {
        title: 'Monthly Budget Check-In',
        badge: 'Budgeting',
        prompt: 'Review my CashCat budget for this month. Show me any overspent categories and suggest moving money from categories with money left over to cover them.',
    },
    {
        title: 'Reconcile Bank Balance',
        badge: 'Reconcile',
        prompt: "My Monzo current account shows £1,245.50 today. Compare it against CashCat and help me find any missing transactions if there's a difference.",
    },
    {
        title: 'Review AI & Auto-Logged Transactions',
        badge: 'Review',
        prompt: 'Show me any CashCat transactions waiting for review so I can double-check their categories and mark them reviewed.',
    },
];

const TOOL_GROUPS = [
    {
        name: 'Overview & Queries',
        tools: ['cashcat_financial_overview', 'cashcat_full_context', 'cashcat_get', 'cashcat_suggest_category'],
    },
    {
        name: 'Transactions, Receipts & Splits',
        tools: [
            'cashcat_create_transaction',
            'cashcat_bulk_create_transactions',
            'cashcat_update_transaction',
            'cashcat_delete_transaction',
            'cashcat_mark_reviewed',
        ],
    },
    {
        name: 'Recurring & Scheduled',
        tools: [
            'cashcat_list_recurring',
            'cashcat_create_recurring',
            'cashcat_update_recurring',
            'cashcat_delete_recurring',
            'cashcat_process_due_recurring',
        ],
    },
    {
        name: 'Budget & Rollovers',
        tools: ['cashcat_assign_budget', 'cashcat_move_budget', 'cashcat_set_month_note'],
    },
    {
        name: 'Accounts & Transfers',
        tools: [
            'cashcat_create_account',
            'cashcat_update_account',
            'cashcat_delete_account',
            'cashcat_create_transfer',
            'cashcat_update_transfer',
            'cashcat_delete_transfer',
            'cashcat_reconcile_account',
        ],
    },
    {
        name: 'Categories, Groups, Vendors & Settings',
        tools: [
            'cashcat_create_group',
            'cashcat_update_group',
            'cashcat_delete_group',
            'cashcat_create_category',
            'cashcat_update_category',
            'cashcat_delete_category',
            'cashcat_manage_vendor',
            'cashcat_set_vendor_mapping',
            'cashcat_update_settings',
        ],
    },
];

const IOS_SHORTCUT_URL = process.env.NEXT_PUBLIC_IOS_SHORTCUT_URL || '';

export default function ConnectAiPage() {
    const supabase = useMemo(() => createClient(), []);
    const isNative = Capacitor.isNativePlatform();
    const [activeTab, setActiveTab] = useState<'oauth' | 'apikey' | 'mobile'>('oauth');
    const [ApiKeyManager, setApiKeyManager] = useState<null | React.ComponentType>(null);
    const [grants, setGrants] = useState<OAuthGrant[]>([]);
    const [grantsLoading, setGrantsLoading] = useState(true);
    const [grantsAvailable, setGrantsAvailable] = useState(true);
    const [urlCopied, setUrlCopied] = useState(false);

    const mcpUrl =
        typeof window !== 'undefined' && !isNative
            ? `${window.location.origin}/api/mcp`
            : 'https://cashcat.app/api/mcp';

    const txApiUrl =
        typeof window !== 'undefined' && !isNative
            ? `${window.location.origin}/api/v1/transactions`
            : 'https://cashcat.app/api/v1/transactions';

    const applePayPayload = JSON.stringify(
        {
            merchant: '<Shortcut Input: Merchant>',
            amount: '<Shortcut Input: Amount>',
            card: '<Shortcut Input: Card or Name>',
            date: '<Current Date (ISO 8601)>',
        },
        null,
        2
    );

    const macroDroidPayload = JSON.stringify(
        {
            notification_text: '{notification_text}',
            notification_title: '{notification_title}',
            account_name: 'Monzo',
        },
        null,
        2
    );

    useEffect(() => {
        if (!isNative) {
            import('@/app/components/api-key-manager').then((mod) => {
                setApiKeyManager(() => mod.default);
            });
        }
    }, [isNative]);

    useEffect(() => {
        let cancelled = false;
        async function loadGrants() {
            try {
                if (!supabase.auth.oauth?.listGrants) {
                    setGrantsAvailable(false);
                    setGrantsLoading(false);
                    return;
                }
                const { data, error } = await supabase.auth.oauth.listGrants();
                if (cancelled) return;
                if (error) {
                    // OAuth server may not be enabled in Supabase yet — degrade quietly
                    setGrantsAvailable(false);
                } else {
                    setGrants(data || []);
                }
            } catch {
                if (!cancelled) setGrantsAvailable(false);
            } finally {
                if (!cancelled) setGrantsLoading(false);
            }
        }
        loadGrants();
        return () => {
            cancelled = true;
        };
    }, [supabase]);

    const copyText = async (
        text: string,
        message = 'Copied!',
        isEndpoint = false,
        onCopied?: () => void
    ) => {
        const ok = await copyToClipboard(text);
        if (ok) {
            toast.success(message);
            onCopied?.();
            if (isEndpoint) {
                setUrlCopied(true);
                setTimeout(() => setUrlCopied(false), 2000);
            }
        } else {
            toast.error('Could not copy automatically. Please select and copy manually.');
        }
    };

    const handleRevokeGrant = async (clientId: string, clientName: string) => {
        if (!confirm(`Disconnect ${clientName}? It will need your approval again to access CashCat.`)) return;
        const { error } = await supabase.auth.oauth.revokeGrant({ clientId });
        if (error) {
            toast.error(error.message || 'Failed to disconnect client');
        } else {
            trackEvent('oauth_grant_revoked');
            setGrants((prev) => prev.filter((g) => g.client.id !== clientId));
            toast.success(`Disconnected ${clientName}`);
        }
    };

    const claudeCodeCmd = `claude mcp add --transport http cashcat ${mcpUrl} --header "Authorization: Bearer cc_live_YOUR_KEY"`;
    const genericJson = JSON.stringify(
        {
            mcpServers: {
                cashcat: {
                    type: 'http',
                    url: mcpUrl,
                    headers: {
                        Authorization: 'Bearer cc_live_YOUR_KEY',
                    },
                },
            },
        },
        null,
        2
    );

    return (
        <ProtectedRoute>
            <div className="min-h-screen bg-background font-[family-name:var(--font-suse)] text-white">
                <Navbar />
                <Sidebar />
                <MobileNav />
                <Toaster
                    containerClassName="mb-[15dvh]"
                    position="bottom-center"
                    toastOptions={{ style: { background: '#222', color: '#fff' } }}
                />

                <main className="pt-[env(safe-area-inset-top)] md:pt-16 pb-36 md:pb-12 px-4 sm:px-6 pt-4 sm:ml-20 lg:ml-[max(16.66%,100px)] fade-in">
                    <div className="max-w-5xl mx-auto space-y-6 mt-2 md:mt-6">
                        {/* Header Banner */}
                        <div className="glass-card-blue p-5 sm:p-8 rounded-2xl border border-green/25 relative overflow-hidden">
                            <h1 className="text-2xl sm:text-4xl font-black tracking-tight mb-2">
                                Connect Your AI Agent
                            </h1>
                            <p className="text-white/70 text-sm sm:text-base max-w-2xl leading-relaxed mb-5 sm:mb-6">
                                Snap a photo of a receipt, drop a bank PDF, or ask for a monthly review in{' '}
                                <strong className="text-white">Claude, ChatGPT, Cursor, OpenCode, or T3 Code</strong>.
                                Your agent can read and manage everything in your CashCat budget, completely free with no bank logins required.
                            </p>

                            {/* One-click MCP URL copy bar */}
                            <div className="bg-black/40 border border-white/15 rounded-xl p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div className="min-w-0">
                                    <div className="text-[11px] font-bold uppercase tracking-wider text-white/45 mb-0.5">
                                        CashCat Remote MCP Endpoint (Streamable HTTP)
                                    </div>
                                    <div className="font-mono text-xs sm:text-base text-green break-all sm:truncate select-all">
                                        {mcpUrl}
                                    </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                    <button
                                        type="button"
                                        onClick={() => copyText(mcpUrl, 'MCP URL copied!', true, () => trackEvent('mcp_url_copied'))}
                                        className="px-4 py-2 bg-green text-black font-bold rounded-lg text-sm hover:bg-green-dark transition-colors"
                                    >
                                        {urlCopied ? 'Copied!' : 'Copy URL'}
                                    </button>
                                    <Link
                                        href="/docs/mcp"
                                        className="px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg text-sm font-medium text-white/85 transition-colors"
                                    >
                                        Full Docs
                                    </Link>
                                </div>
                            </div>
                        </div>

                        {/* Setup Mode Tabs */}
                        <div className="p-5 sm:p-6 bg-white/[.02] rounded-2xl border border-white/10 space-y-5">
                            <div className="flex flex-wrap gap-2 border-b border-white/10 pb-4">
                                <button
                                    onClick={() => {
                                        setActiveTab('oauth');
                                        trackEvent('connect_tab_switched', { tab: 'oauth' });
                                    }}
                                    className={`px-4 py-2 rounded-xl text-sm font-bold transition-all ${
                                        activeTab === 'oauth'
                                            ? 'bg-green text-black'
                                            : 'bg-white/5 text-white/70 hover:bg-white/10 hover:text-white'
                                    }`}
                                >
                                    1-Click OAuth (Claude &amp; ChatGPT)
                                </button>
                                <button
                                    onClick={() => {
                                        setActiveTab('apikey');
                                        trackEvent('connect_tab_switched', { tab: 'apikey' });
                                    }}
                                    className={`px-4 py-2 rounded-xl text-sm font-bold transition-all ${
                                        activeTab === 'apikey'
                                            ? 'bg-green text-black'
                                            : 'bg-white/5 text-white/70 hover:bg-white/10 hover:text-white'
                                    }`}
                                >
                                    API Key (Claude Code, Cursor, OpenCode, T3)
                                </button>
                                <button
                                    onClick={() => {
                                        setActiveTab('mobile');
                                        trackEvent('connect_tab_switched', { tab: 'mobile' });
                                    }}
                                    className={`px-4 py-2 rounded-xl text-sm font-bold transition-all ${
                                        activeTab === 'mobile'
                                            ? 'bg-green text-black'
                                            : 'bg-white/5 text-white/70 hover:bg-white/10 hover:text-white'
                                    }`}
                                >
                                    Apple Pay &amp; Android Auto-Log
                                </button>
                            </div>

                            {activeTab === 'oauth' ? (
                                <div className="space-y-4">
                                    <p className="text-sm text-white/75 leading-relaxed">
                                        Best for <strong className="text-white">Claude Mobile</strong> (snapping receipt photos on the go),{' '}
                                        <strong className="text-white">Claude.ai</strong>, and{' '}
                                        <strong className="text-white">ChatGPT</strong>. No manual keys needed because CashCat supports automatic OAuth 2.1 discovery.
                                    </p>

                                    <ol className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
                                        <li className="p-4 rounded-xl bg-white/[.04] border border-white/10 space-y-1.5">
                                            <span className="text-xs font-black text-green uppercase tracking-wider">Step 1</span>
                                            <div className="font-bold text-white">Add Custom MCP Connector</div>
                                            <p className="text-white/65 text-xs leading-relaxed">
                                                In Claude (Settings &rarr; Connectors &rarr; Add custom connector) or ChatGPT Apps/MCP settings, paste <code className="text-green">{mcpUrl}</code>.
                                            </p>
                                        </li>
                                        <li className="p-4 rounded-xl bg-white/[.04] border border-white/10 space-y-1.5">
                                            <span className="text-xs font-black text-green uppercase tracking-wider">Step 2</span>
                                            <div className="font-bold text-white">Sign In &amp; Approve</div>
                                            <p className="text-white/65 text-xs leading-relaxed">
                                                Your client automatically discovers CashCat&apos;s OAuth 2.1 metadata and opens the CashCat consent page. Click <strong className="text-white">Allow Access</strong>.
                                            </p>
                                        </li>
                                        <li className="p-4 rounded-xl bg-white/[.04] border border-white/10 space-y-1.5">
                                            <span className="text-xs font-black text-green uppercase tracking-wider">Step 3</span>
                                            <div className="font-bold text-white">Snap a Receipt!</div>
                                            <p className="text-white/65 text-xs leading-relaxed">
                                                Take a photo of a receipt or paste a bank statement and ask your agent to log it to CashCat. It auto-checks duplicates and flags new entries for review.
                                            </p>
                                        </li>
                                    </ol>
                                </div>
                            ) : activeTab === 'apikey' ? (
                                <div className="space-y-4">
                                    <p className="text-sm text-white/75 leading-relaxed">
                                        Best for developer tools and terminal agents. Create a scoped API key below, then paste one of these configs:
                                    </p>

                                    <div className="space-y-3">
                                        <div>
                                            <div className="flex items-center justify-between text-xs text-white/50 mb-1.5">
                                                <span className="uppercase tracking-wider font-semibold">Claude Code CLI</span>
                                                <button
                                                    onClick={() =>
                                                        copyText(claudeCodeCmd, 'Command copied!', false, () =>
                                                            trackEvent('mcp_snippet_copied', { kind: 'claude_code' })
                                                        )
                                                    }
                                                    className="text-green hover:underline font-medium"
                                                >
                                                    Copy
                                                </button>
                                            </div>
                                            <pre className="bg-black/50 p-3.5 rounded-xl border border-white/10 font-mono text-xs overflow-x-auto text-white/85">
                                                {claudeCodeCmd}
                                            </pre>
                                        </div>

                                        <div>
                                            <div className="flex items-center justify-between text-xs text-white/50 mb-1.5">
                                                <span className="uppercase tracking-wider font-semibold">
                                                    Cursor / OpenCode / T3 Code / Generic MCP JSON
                                                </span>
                                                <button
                                                    onClick={() =>
                                                        copyText(genericJson, 'JSON config copied!', false, () =>
                                                            trackEvent('mcp_snippet_copied', { kind: 'mcp_json' })
                                                        )
                                                    }
                                                    className="text-green hover:underline font-medium"
                                                >
                                                    Copy
                                                </button>
                                            </div>
                                            <pre className="bg-black/50 p-3.5 rounded-xl border border-white/10 font-mono text-xs overflow-x-auto text-white/85">
                                                {genericJson}
                                            </pre>
                                        </div>
                                    </div>
                                </div>
                            ) : (
                                <div className="space-y-6">
                                    <p className="text-sm text-white/75 leading-relaxed">
                                        Get <strong className="text-white">instant real-time auto-logging with zero Open Banking</strong>.
                                        Every spend auto-categorizes by merchant, matches your card/account, and appears tagged{' '}
                                        <code className="text-green">Auto</code> + <code className="text-amber-300">Review</code>.
                                    </p>

                                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                                        {/* iOS Apple Pay Shortcut Card */}
                                        <div className="p-4 sm:p-5 rounded-xl bg-white/[.04] border border-white/10 space-y-3">
                                            <div className="flex items-center justify-between gap-2">
                                                <h3 className="font-bold text-base text-white">iPhone · Apple Pay (60s Setup)</h3>
                                                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-green/20 text-green">
                                                    iOS Shortcuts
                                                </span>
                                            </div>
                                            {IOS_SHORTCUT_URL && (
                                                <a
                                                    href={IOS_SHORTCUT_URL}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    onClick={() => trackEvent('ios_shortcut_clicked')}
                                                    className="block w-full py-2.5 px-4 rounded-lg bg-green text-black font-bold text-sm text-center hover:bg-green-dark transition-colors"
                                                >
                                                    Install 1-Click iCloud Shortcut &rarr;
                                                </a>
                                            )}
                                            <ol className="list-decimal ml-4 space-y-1.5 text-xs text-white/75 leading-relaxed">
                                                <li>Create a <strong>Read &amp; Write</strong> API key below.</li>
                                                <li>Open Apple <strong>Shortcuts &rarr; Automation &rarr; + &rarr; Transaction (Wallet)</strong>.</li>
                                                <li>Select your card(s) and set <strong>Run Immediately</strong> &rarr; <strong>New Blank Automation</strong>.</li>
                                                <li>Add <strong>Dictionary</strong> with keys <code className="text-green">merchant</code>, <code className="text-green">amount</code>, <code className="text-green">card</code>, <code className="text-green">date</code> mapped to Apple Pay&apos;s magic variables.</li>
                                                <li>Add <strong>Get Contents of URL</strong> &rarr; <strong>POST</strong> to <code className="text-green">{txApiUrl}</code> with header <code>Authorization: Bearer cc_live_...</code> and Body = JSON (your Dictionary).</li>
                                            </ol>
                                            <div className="flex items-center justify-between text-[11px] text-white/50 pt-1">
                                                <span className="uppercase font-semibold">Apple Pay JSON Shape</span>
                                                <button
                                                    onClick={() =>
                                                        copyText(applePayPayload, 'Apple Pay JSON template copied!', false, () =>
                                                            trackEvent('mcp_snippet_copied', { kind: 'apple_pay' })
                                                        )
                                                    }
                                                    className="text-green hover:underline font-medium"
                                                >
                                                    Copy JSON
                                                </button>
                                            </div>
                                            <pre className="bg-black/50 p-3 rounded-lg border border-white/10 font-mono text-[11px] overflow-x-auto text-white/80">
                                                {applePayPayload}
                                            </pre>
                                        </div>

                                        {/* Android Monzo / Starling Card */}
                                        <div className="p-4 sm:p-5 rounded-xl bg-white/[.04] border border-white/10 space-y-3">
                                            <div className="flex items-center justify-between gap-2">
                                                <h3 className="font-bold text-base text-white">Android · Monzo / Starling / Chase</h3>
                                                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue/20 text-blue">
                                                    MacroDroid / Tasker
                                                </span>
                                            </div>
                                            <ol className="list-decimal ml-4 space-y-1.5 text-xs text-white/75 leading-relaxed">
                                                <li>Install <strong>MacroDroid</strong> (free) or <strong>Tasker</strong> and grant Notification Access.</li>
                                                <li>Add Trigger: <strong>Device Events &rarr; Notification &rarr; Notification Received</strong> &rarr; select <strong>Monzo</strong>, <strong>Starling Bank</strong>, <strong>Chase</strong>, or <strong>Revolut</strong>.</li>
                                                <li>Add Action: <strong>Web Interactions &rarr; HTTP Request</strong> &rarr; <strong>POST</strong> <code className="text-green">{txApiUrl}</code>.</li>
                                                <li>Add Headers: <code>Content-Type: application/json</code> and <code>Authorization: Bearer cc_live_...</code>.</li>
                                                <li>Paste the body below (<strong>no regex needed</strong>; CashCat parses amounts, vendors, and refunds server-side).</li>
                                            </ol>
                                            <div className="flex items-center justify-between text-[11px] text-white/50 pt-1">
                                                <span className="uppercase font-semibold">MacroDroid Body (click to copy)</span>
                                                <button
                                                    onClick={() =>
                                                        copyText(macroDroidPayload, 'MacroDroid payload copied!', false, () =>
                                                            trackEvent('mcp_snippet_copied', { kind: 'android_macrodroid' })
                                                        )
                                                    }
                                                    className="text-green hover:underline font-medium"
                                                >
                                                    Copy JSON
                                                </button>
                                            </div>
                                            <pre className="bg-black/50 p-3 rounded-lg border border-white/10 font-mono text-[11px] overflow-x-auto text-white/80">
                                                {macroDroidPayload}
                                            </pre>
                                            <p className="text-[11px] text-white/50">
                                                Advanced: Prefer official server-to-server Monzo/Starling Developer Webhooks? See the 20-line Cloudflare Worker recipe in{' '}
                                                <Link href="/docs/mcp#mobile-automations" className="text-green hover:underline">
                                                    MCP &amp; Automation Docs &rarr;
                                                </Link>.
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Connected OAuth Clients */}
                        {grantsAvailable && (
                            <div className="p-5 bg-white/[.03] rounded-xl border border-white/10">
                                <h2 className="text-lg font-semibold mb-1">Connected OAuth AI Clients</h2>
                                <p className="text-sm text-white/60 mb-4">
                                    Apps connected to your CashCat account via OAuth 2.1. Revoke access anytime.
                                </p>
                                {grantsLoading ? (
                                    <div className="text-sm text-white/50">Checking connected clients…</div>
                                ) : grants.length === 0 ? (
                                    <div className="text-sm text-white/50 py-3 px-3 rounded-lg bg-black/20 border border-white/5">
                                        No OAuth clients connected yet. Add <code className="text-green">{mcpUrl}</code> in Claude or ChatGPT to connect.
                                    </div>
                                ) : (
                                    <div className="space-y-2">
                                        {grants.map((grant) => (
                                            <div
                                                key={grant.client.id}
                                                className="flex items-center justify-between gap-3 p-3 bg-white/[.04] rounded-lg border border-white/5"
                                            >
                                                <div>
                                                    <div className="font-medium text-sm text-white">
                                                        {grant.client.name || 'Connected AI Client'}
                                                    </div>
                                                    <div className="text-xs text-white/45 mt-0.5">
                                                        Connected {new Date(grant.granted_at).toLocaleDateString()} · Scopes:{' '}
                                                        {grant.scopes.join(', ') || 'mcp'}
                                                    </div>
                                                </div>
                                                <button
                                                    onClick={() =>
                                                        handleRevokeGrant(grant.client.id, grant.client.name || 'this client')
                                                    }
                                                    className="text-red-400 hover:text-red-300 text-xs px-3 py-1.5 rounded-lg hover:bg-red-500/10"
                                                >
                                                    Disconnect
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Personal API Key Manager */}
                        {!isNative ? (
                            ApiKeyManager && <ApiKeyManager />
                        ) : (
                            <div className="p-5 bg-white/[.03] rounded-xl border border-white/10 text-sm text-white/70">
                                <h2 className="text-base font-semibold text-white mb-1">Personal API Keys</h2>
                                <p>
                                    You can connect Claude Mobile or ChatGPT right away with the OAuth URL above. To generate scoped static API keys for desktop developer tools, visit{' '}
                                    <span className="text-green font-semibold">cashcat.app/connect</span> in your browser.
                                </p>
                            </div>
                        )}

                        {/* Example Prompts Cheat Sheet */}
                        <div className="p-5 sm:p-6 bg-white/[.02] rounded-2xl border border-white/10">
                            <div className="flex items-center justify-between mb-4">
                                <div>
                                    <h2 className="text-lg font-semibold">Try These Prompts</h2>
                                    <p className="text-sm text-white/60">Click any prompt to copy and paste into your AI client.</p>
                                </div>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                {EXAMPLE_PROMPTS.map((item) => (
                                    <button
                                        key={item.title}
                                        onClick={() =>
                                            copyText(item.prompt, `Copied "${item.title}" prompt!`, false, () =>
                                                trackEvent('mcp_prompt_copied', { title: item.title })
                                            )
                                        }
                                        className="text-left p-4 rounded-xl bg-white/[.03] hover:bg-white/[.07] border border-white/10 hover:border-green/40 transition-all group"
                                    >
                                        <div className="flex items-center justify-between gap-2 mb-1.5">
                                            <span className="font-bold text-sm text-white group-hover:text-green transition-colors">
                                                {item.title}
                                            </span>
                                            <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/10 text-white/70">
                                                {item.badge}
                                            </span>
                                        </div>
                                        <p className="text-xs text-white/60 leading-relaxed">&ldquo;{item.prompt}&rdquo;</p>
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Supported Tool Overview */}
                        <details className="p-5 bg-white/[.02] rounded-2xl border border-white/10">
                            <summary className="cursor-pointer font-semibold text-sm text-white/90 flex items-center justify-between gap-2">
                                <span>See all 33 supported MCP tools</span>
                                <span className="text-xs text-green shrink-0">Expand</span>
                            </summary>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4 pt-4 border-t border-white/10">
                                {TOOL_GROUPS.map((group) => (
                                    <div key={group.name} className="space-y-1.5">
                                        <div className="text-xs font-bold uppercase tracking-wider text-green">{group.name}</div>
                                        <div className="flex flex-wrap gap-1.5">
                                            {group.tools.map((tool) => (
                                                <code
                                                    key={tool}
                                                    className="text-[11px] px-2 py-1 rounded bg-black/40 border border-white/10 text-white/80 font-mono"
                                                >
                                                    {tool}
                                                </code>
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </details>
                    </div>
                </main>
            </div>
        </ProtectedRoute>
    );
}
