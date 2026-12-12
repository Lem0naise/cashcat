'use client';

import { useState, useEffect } from 'react';
import { createApiKey, revokeApiKey, getApiKeys, type ApiKey } from '@/app/actions/api-keys';
import type { ApiKeyScope } from '@/lib/auth-api';
import { copyToClipboard } from '@/lib/clipboard';
import { trackEvent } from '@/lib/analytics';
import toast from 'react-hot-toast';

export default function ApiKeyManager() {
    const [keys, setKeys] = useState<ApiKey[]>([]);
    const [loading, setLoading] = useState(true);
    const [newKey, setNewKey] = useState<string | null>(null);
    const [newKeyScope, setNewKeyScope] = useState<ApiKeyScope>('read_write');
    const [showCreateModal, setShowCreateModal] = useState(false);
    const [keyName, setKeyName] = useState('');
    const [selectedScope, setSelectedScope] = useState<ApiKeyScope>('read_write');

    useEffect(() => {
        loadKeys();
    }, []);

    const loadKeys = async () => {
        const { data, error } = await getApiKeys();
        if (error) {
            toast.error(error);
        } else if (data) {
            setKeys(data);
        }
        setLoading(false);
    };

    const handleCreate = async () => {
        if (!keyName.trim()) return;

        const result = await createApiKey(keyName, selectedScope);
        if ('error' in result) {
            toast.error(result.error || 'Failed to create key');
        } else {
            setNewKey(result.key);
            setNewKeyScope(result.apiKey.scope);
            setKeys([result.apiKey, ...keys]);
            setKeyName('');
            trackEvent('api_key_created', { scope: result.apiKey.scope });
            toast.success('API Key created');
        }
    };

    const handleRevoke = async (id: string) => {
        if (!confirm('Revoke this key? Any agent or script using it will immediately lose access.')) return;

        const { success, error } = await revokeApiKey(id);
        if (success) {
            setKeys(keys.filter((k) => k.id !== id));
            trackEvent('api_key_revoked');
            toast.success('API Key revoked');
        } else {
            toast.error(error || 'Failed to revoke key');
        }
    };

    const copyText = async (
        text: string,
        label = 'Copied to clipboard',
        kind?: 'raw_key' | 'claude_code' | 'mcp_json'
    ) => {
        const ok = await copyToClipboard(text);
        if (ok) {
            if (kind) trackEvent('api_key_copied', { kind });
            toast.success(label);
        } else {
            toast.error('Could not copy automatically. Please select and copy manually.');
        }
    };

    const mcpEndpoint =
        typeof window !== 'undefined' ? `${window.location.origin}/api/mcp` : 'https://cashcat.app/api/mcp';

    const claudeCodeSnippet = newKey
        ? `claude mcp add --transport http cashcat ${mcpEndpoint} --header "Authorization: Bearer ${newKey}"`
        : '';

    const jsonConfigSnippet = newKey
        ? JSON.stringify(
            {
                mcpServers: {
                    cashcat: {
                        type: 'http',
                        url: mcpEndpoint,
                        headers: {
                            Authorization: `Bearer ${newKey}`,
                        },
                    },
                },
            },
            null,
            2
        )
        : '';

    return (
        <div className="p-5 bg-white/[.03] rounded-xl border border-white/10">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
                <div>
                    <h2 className="text-lg font-semibold text-white">Personal API Keys (MCP &amp; REST)</h2>
                    <p className="text-sm text-white/60 mt-0.5">
                        Use for Claude Code, Cursor, OpenCode, T3 Code, scripts, or curl.{' '}
                        <a href="/docs/mcp" className="text-green hover:underline">
                            MCP Docs &rarr;
                        </a>
                    </p>
                </div>
                <button
                    onClick={() => {
                        setSelectedScope('read_write');
                        setShowCreateModal(true);
                    }}
                    className="px-4 py-2 bg-green text-black rounded-lg hover:bg-green-dark transition-colors text-sm font-bold shrink-0"
                >
                    + Create API Key
                </button>
            </div>

            {loading ? (
                <div className="text-sm text-white/50 py-4">Loading keys…</div>
            ) : keys.length === 0 ? (
                <div className="text-sm text-white/50 py-4 px-3 rounded-lg bg-black/20 border border-white/5">
                    No API keys yet. Create one to connect local agents, or use one-click OAuth 2.1 in Claude &amp; ChatGPT.
                </div>
            ) : (
                <div className="space-y-2">
                    {keys.map((key) => (
                        <div
                            key={key.id}
                            className="flex items-center justify-between gap-3 p-3 bg-white/[.04] rounded-lg border border-white/5"
                        >
                            <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-medium text-sm text-white truncate">{key.name}</span>
                                    <span
                                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                                            key.scope === 'read'
                                                ? 'bg-blue/15 text-blue border-blue/30'
                                                : 'bg-green/15 text-green border-green/30'
                                        }`}
                                    >
                                        {key.scope === 'read' ? 'Read Only' : 'Read & Write'}
                                    </span>
                                </div>
                                <div className="text-xs text-white/50 font-mono mt-1">
                                    {key.key_prefix}…
                                </div>
                                <div className="text-xs text-white/40 mt-1 flex items-center gap-3 flex-wrap">
                                    <span>Created {new Date(key.created_at).toLocaleDateString()}</span>
                                    <span>
                                        {key.last_used_at
                                            ? `Last used ${new Date(key.last_used_at).toLocaleDateString()}`
                                            : 'Never used'}
                                    </span>
                                </div>
                            </div>
                            <button
                                onClick={() => handleRevoke(key.id)}
                                className="text-red-400 hover:text-red-300 text-xs px-3 py-1.5 rounded-lg hover:bg-red-500/10 border border-transparent hover:border-red-500/20 shrink-0 transition-colors"
                            >
                                Revoke
                            </button>
                        </div>
                    ))}
                </div>
            )}

            {showCreateModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
                    <div className="bg-[#161a1e] p-6 rounded-2xl max-w-lg w-full border border-white/15 shadow-2xl max-h-[90vh] overflow-y-auto">
                        {!newKey ? (
                            <>
                                <h3 className="text-lg font-bold mb-1">Create API Key</h3>
                                <p className="text-xs text-white/60 mb-4">
                                    Choose a name and permission scope for your agent or script.
                                </p>

                                <label className="block text-xs font-semibold uppercase tracking-wider text-white/50 mb-1.5">
                                    Key Name
                                </label>
                                <input
                                    type="text"
                                    placeholder="e.g. Claude Code, Receipt Scanner, Cursor"
                                    className="w-full bg-white/[.05] border border-white/10 rounded-lg p-3 text-sm mb-4 focus:outline-none focus:border-green/50"
                                    value={keyName}
                                    onChange={(e) => setKeyName(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' && keyName.trim()) handleCreate();
                                    }}
                                    autoFocus
                                />

                                <label className="block text-xs font-semibold uppercase tracking-wider text-white/50 mb-2">
                                    Permissions
                                </label>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-6">
                                    <button
                                        type="button"
                                        onClick={() => setSelectedScope('read_write')}
                                        className={`text-left p-3 rounded-xl border transition-all ${
                                            selectedScope === 'read_write'
                                                ? 'bg-green/10 border-green/50 text-white'
                                                : 'bg-white/[.03] border-white/10 text-white/70 hover:bg-white/[.06]'
                                        }`}
                                    >
                                        <div className="font-semibold text-sm flex items-center justify-between">
                                            Read &amp; Write
                                            {selectedScope === 'read_write' && <span className="text-green text-xs">Selected</span>}
                                        </div>
                                        <p className="text-xs text-white/55 mt-1">
                                            Full MCP access: log receipts, import statements, update budgets &amp; categories.
                                        </p>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setSelectedScope('read')}
                                        className={`text-left p-3 rounded-xl border transition-all ${
                                            selectedScope === 'read'
                                                ? 'bg-blue/15 border-blue/50 text-white'
                                                : 'bg-white/[.03] border-white/10 text-white/70 hover:bg-white/[.06]'
                                        }`}
                                    >
                                        <div className="font-semibold text-sm flex items-center justify-between">
                                            Read Only
                                            {selectedScope === 'read' && <span className="text-blue text-xs">Selected</span>}
                                        </div>
                                        <p className="text-xs text-white/55 mt-1">
                                            Analytics and advice only. Cannot create, edit, or delete data.
                                        </p>
                                    </button>
                                </div>

                                <div className="flex justify-end gap-2">
                                    <button
                                        onClick={() => setShowCreateModal(false)}
                                        className="px-4 py-2 text-white/60 hover:text-white text-sm"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        onClick={handleCreate}
                                        disabled={!keyName.trim()}
                                        className="px-4 py-2 bg-green text-black rounded-lg hover:bg-green-dark disabled:opacity-50 text-sm font-bold"
                                    >
                                        Generate Key
                                    </button>
                                </div>
                            </>
                        ) : (
                            <>
                                <div className="flex items-center gap-2 mb-2">
                                    <h3 className="text-lg font-bold text-green">Key Created!</h3>
                                    <span className="text-xs px-2 py-0.5 rounded-full bg-white/10 text-white/80">
                                        {newKeyScope === 'read' ? 'Read Only' : 'Read & Write'}
                                    </span>
                                </div>
                                <p className="text-sm text-white/70 mb-4">
                                    Copy this key or one of the ready-to-paste MCP configs now. You won&apos;t see the raw key again.
                                </p>

                                <div className="space-y-4 mb-6">
                                    <div>
                                        <div className="flex items-center justify-between text-xs text-white/50 mb-1">
                                            <span className="uppercase tracking-wider font-semibold">API Key</span>
                                            <button
                                                onClick={() => copyText(newKey, 'API key copied!', 'raw_key')}
                                                className="text-green hover:underline font-medium"
                                            >
                                                Copy Key
                                            </button>
                                        </div>
                                        <div
                                            onClick={() => copyText(newKey, 'API key copied!', 'raw_key')}
                                            className="bg-black/60 p-3 rounded-lg border border-green/30 font-mono text-xs break-all cursor-pointer hover:bg-black/80"
                                        >
                                            {newKey}
                                        </div>
                                    </div>

                                    <div>
                                        <div className="flex items-center justify-between text-xs text-white/50 mb-1">
                                            <span className="uppercase tracking-wider font-semibold">Claude Code (1-Line CLI)</span>
                                            <button
                                                onClick={() => copyText(claudeCodeSnippet, 'Claude Code command copied!', 'claude_code')}
                                                className="text-green hover:underline font-medium"
                                            >
                                                Copy Command
                                            </button>
                                        </div>
                                        <pre className="bg-black/60 p-3 rounded-lg border border-white/10 font-mono text-[11px] overflow-x-auto text-white/80">
                                            {claudeCodeSnippet}
                                        </pre>
                                    </div>

                                    <div>
                                        <div className="flex items-center justify-between text-xs text-white/50 mb-1">
                                            <span className="uppercase tracking-wider font-semibold">JSON Config (Cursor / OpenCode / Generic)</span>
                                            <button
                                                onClick={() => copyText(jsonConfigSnippet, 'MCP JSON config copied!', 'mcp_json')}
                                                className="text-green hover:underline font-medium"
                                            >
                                                Copy JSON
                                            </button>
                                        </div>
                                        <pre className="bg-black/60 p-3 rounded-lg border border-white/10 font-mono text-[11px] overflow-x-auto text-white/80">
                                            {jsonConfigSnippet}
                                        </pre>
                                    </div>
                                </div>

                                <button
                                    onClick={() => {
                                        setNewKey(null);
                                        setShowCreateModal(false);
                                    }}
                                    className="w-full py-2.5 bg-green text-black hover:bg-green-dark rounded-lg text-sm font-bold transition-colors"
                                >
                                    Done, I&apos;ve Saved It
                                </button>
                            </>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
