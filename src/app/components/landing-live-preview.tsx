'use client';

import { useState } from 'react';
import Link from 'next/link';

interface DemoTx {
    id: string;
    vendor: string;
    category: string;
    amount: number;
    date: string;
    badge?: 'MCP' | 'Auto' | 'Recurring' | 'Split';
    needsReview?: boolean;
}

const INITIAL_TXS: DemoTx[] = [
    {
        id: '1',
        vendor: 'Landlord — Flat Rent',
        category: 'Rent & Bills',
        amount: -850,
        date: '1 Dec',
        badge: 'Recurring',
    },
    {
        id: '2',
        vendor: 'Pret A Manger',
        category: 'Dining Out',
        amount: -5.4,
        date: '10 Dec',
        badge: 'Auto',
        needsReview: true,
    },
    {
        id: '3',
        vendor: 'Sainsbury\'s Local',
        category: 'Groceries',
        amount: -32.6,
        date: '11 Dec',
        badge: 'MCP',
        needsReview: true,
    },
];

export function LandingLivePreview() {
    const [tab, setTab] = useState<'budget' | 'transactions'>('budget');
    const [groceriesAssigned, setGroceriesAssigned] = useState(220);
    const [groceriesSpent, setGroceriesSpent] = useState(98.4);
    const [householdSpent, setHouseholdSpent] = useState(24.0);
    const [receiptSimulated, setReceiptSimulated] = useState(false);
    const [txs, setTxs] = useState<DemoTx[]>(INITIAL_TXS);

    const groceriesLeft = Math.round((groceriesAssigned + 18 - groceriesSpent) * 100) / 100;
    const householdLeft = Math.round((60 - householdSpent) * 100) / 100;
    const unreviewedCount = txs.filter((t) => t.needsReview).length;

    const handleSimulateSplitReceipt = () => {
        if (receiptSimulated) return;
        setReceiptSimulated(true);
        setGroceriesSpent((s) => Math.round((s + 35.0) * 100) / 100);
        setHouseholdSpent((s) => Math.round((s + 13.0) * 100) / 100);
        setTxs((prev) => [
            {
                id: 'split-1',
                vendor: 'Tesco Superstore',
                category: 'Groceries (Split 1/2)',
                amount: -35.0,
                date: 'Just now',
                badge: 'MCP',
                needsReview: true,
            },
            {
                id: 'split-2',
                vendor: 'Tesco Superstore',
                category: 'Household (Split 2/2)',
                amount: -13.0,
                date: 'Just now',
                badge: 'Split',
                needsReview: true,
            },
            ...prev,
        ]);
    };

    const handleMarkAllReviewed = () => {
        setTxs((prev) => prev.map((t) => ({ ...t, needsReview: false })));
    };

    const categories = [
        { name: 'Groceries', group: 'Food', assigned: groceriesAssigned, rollover: 18, spent: groceriesSpent, goal: 220, left: groceriesLeft },
        { name: 'Household', group: 'Home', assigned: 60, rollover: 0, spent: householdSpent, goal: 60, left: householdLeft },
        { name: 'Dining Out', group: 'Food', assigned: 90, rollover: 12, spent: 44.4, goal: 90, left: 57.6 },
        { name: 'Rent & Bills', group: 'Fixed', assigned: 950, rollover: 0, spent: 850, goal: 950, left: 100 },
    ];

    return (
        <div className="max-w-6xl mx-auto mb-24">
            <div className="glass-card-blue rounded-3xl border border-white/15 overflow-hidden shadow-2xl">
                {/* Browser Chrome Header */}
                <div className="px-4 sm:px-6 py-3.5 bg-black/40 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <div className="flex items-center gap-1.5">
                            <span className="w-3 h-3 rounded-full bg-white/20" />
                            <span className="w-3 h-3 rounded-full bg-white/20" />
                            <span className="w-3 h-3 rounded-full bg-white/20" />
                        </div>
                        <span className="font-mono text-xs text-white/50">cashcat.app/budget</span>
                    </div>

                    <div className="flex items-center gap-1.5 bg-white/[.04] p-1 rounded-xl border border-white/10">
                        <button
                            onClick={() => setTab('budget')}
                            className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                                tab === 'budget' ? 'bg-green text-black' : 'text-white/65 hover:text-white'
                            }`}
                        >
                            Budget View
                        </button>
                        <button
                            onClick={() => setTab('transactions')}
                            className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 ${
                                tab === 'transactions' ? 'bg-green text-black' : 'text-white/65 hover:text-white'
                            }`}
                        >
                            Transactions
                            {unreviewedCount > 0 && (
                                <span
                                    className={`text-[10px] px-1.5 py-0.2 rounded-full font-black ${
                                        tab === 'transactions' ? 'bg-black/20 text-black' : 'bg-green/20 text-green'
                                    }`}
                                >
                                    {unreviewedCount}
                                </span>
                            )}
                        </button>
                    </div>

                    <div className="flex items-center gap-2">
                        <button
                            onClick={handleSimulateSplitReceipt}
                            disabled={receiptSimulated}
                            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-green/20 hover:bg-green/30 text-green border border-green/40 disabled:opacity-50 transition-colors"
                        >
                            {receiptSimulated ? '✓ £48 Split Receipt Logged' : '▶ Simulate £48 MCP Split Receipt'}
                        </button>
                    </div>
                </div>

                {/* Live Interactive Workspace Body */}
                <div className="p-5 sm:p-8 bg-[#0b0d11]/80">
                    {/* Top Metrics Strip */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
                        <div className="p-3.5 rounded-xl bg-white/[.03] border border-white/10">
                            <div className="text-[11px] text-white/45 uppercase tracking-wider">Net Worth</div>
                            <div className="text-xl font-black text-green tabular-nums mt-0.5">
                                £{(4285.4 - (receiptSimulated ? 48 : 0)).toLocaleString('en-GB', { minimumFractionDigits: 2 })}
                            </div>
                        </div>
                        <div className="p-3.5 rounded-xl bg-white/[.03] border border-white/10">
                            <div className="text-[11px] text-white/45 uppercase tracking-wider">Assigned This Month</div>
                            <div className="text-xl font-black text-white tabular-nums mt-0.5">
                                £{(groceriesAssigned + 1100).toLocaleString('en-GB', { minimumFractionDigits: 2 })}
                            </div>
                        </div>
                        <div className="p-3.5 rounded-xl bg-white/[.03] border border-white/10">
                            <div className="text-[11px] text-white/45 uppercase tracking-wider">Groceries Left</div>
                            <div className={`text-xl font-black tabular-nums mt-0.5 ${groceriesLeft < 0 ? 'text-reddy' : 'text-green'}`}>
                                £{groceriesLeft.toFixed(2)}
                            </div>
                        </div>
                        <div className="p-3.5 rounded-xl bg-white/[.03] border border-white/10">
                            <div className="text-[11px] text-white/45 uppercase tracking-wider">MCP Status</div>
                            <div className="text-sm font-bold text-green mt-1.5 flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-green animate-pulse" />
                                Connected · 33 Tools
                            </div>
                        </div>
                    </div>

                    {tab === 'budget' ? (
                        <div className="space-y-3">
                            <div className="flex items-center justify-between text-xs text-white/45 px-1">
                                <span>INTERACTIVE PREVIEW — CLICK +£10 / -£10 OR SIMULATE AN MCP SPLIT RECEIPT ABOVE</span>
                                <Link href="/learn" className="text-green hover:underline font-semibold">
                                    Full Interactive Walkthrough &rarr;
                                </Link>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                {categories.map((cat) => {
                                    const pct = Math.min(100, Math.max(0, Math.round((cat.spent / (cat.assigned + cat.rollover || 1)) * 100)));
                                    return (
                                        <div
                                            key={cat.name}
                                            className="p-4 rounded-xl bg-white/[.04] border border-white/10 flex flex-col gap-2.5"
                                        >
                                            <div className="flex items-center justify-between gap-2">
                                                <div>
                                                    <div className="font-bold text-white text-sm flex items-center gap-2">
                                                        {cat.name}
                                                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-white/50 font-normal">
                                                            {cat.group}
                                                        </span>
                                                    </div>
                                                    <div className="text-xs text-white/50 mt-0.5 tabular-nums">
                                                        Assigned £{cat.assigned} {cat.rollover > 0 ? `+ £${cat.rollover} rollover` : ''} · Spent £{cat.spent.toFixed(2)}
                                                    </div>
                                                </div>
                                                <div className="text-right">
                                                    <div className={`font-black text-base tabular-nums ${cat.left < 0 ? 'text-reddy' : 'text-green'}`}>
                                                        £{cat.left.toFixed(2)}
                                                    </div>
                                                    <div className="text-[10px] text-white/40 uppercase">left</div>
                                                </div>
                                            </div>
                                            <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                                                <div
                                                    className={`h-full rounded-full transition-all duration-300 ${
                                                        cat.left < 0 ? 'bg-reddy' : 'bg-green'
                                                    }`}
                                                    style={{ width: `${pct}%` }}
                                                />
                                            </div>
                                            {cat.name === 'Groceries' && (
                                                <div className="flex items-center justify-between pt-1">
                                                    <span className="text-[11px] text-white/45">Try adjusting assignment:</span>
                                                    <div className="flex gap-1.5">
                                                        <button
                                                            onClick={() => setGroceriesAssigned((v) => Math.max(0, v - 10))}
                                                            className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-xs font-bold text-white"
                                                        >
                                                            -£10
                                                        </button>
                                                        <button
                                                            onClick={() => setGroceriesAssigned((v) => v + 10)}
                                                            className="px-2 py-0.5 rounded bg-green/20 hover:bg-green/30 text-xs font-bold text-green"
                                                        >
                                                            +£10
                                                        </button>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-3">
                            {unreviewedCount > 0 && (
                                <div className="p-3 rounded-xl bg-green/10 border border-green/30 flex items-center justify-between gap-3">
                                    <span className="text-xs sm:text-sm text-green font-semibold">
                                        {unreviewedCount} AI / Auto-logged transaction{unreviewedCount === 1 ? '' : 's'} waiting for review
                                    </span>
                                    <button
                                        onClick={handleMarkAllReviewed}
                                        className="px-3 py-1 rounded-lg bg-green text-black font-bold text-xs hover:bg-green-dark shrink-0"
                                    >
                                        Mark All Reviewed ✓
                                    </button>
                                </div>
                            )}

                            <div className="space-y-2">
                                {txs.map((tx) => (
                                    <div
                                        key={tx.id}
                                        className="flex items-center justify-between gap-3 p-3 rounded-xl bg-white/[.04] border border-white/10"
                                    >
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <span className="font-semibold text-sm text-white truncate">{tx.vendor}</span>
                                                {tx.badge && (
                                                    <span
                                                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                                                            tx.badge === 'MCP'
                                                                ? 'bg-green/15 text-green border-green/30'
                                                                : tx.badge === 'Auto'
                                                                    ? 'bg-blue/15 text-blue border-blue/30'
                                                                    : tx.badge === 'Split'
                                                                        ? 'bg-purple-500/15 text-purple-300 border-purple-500/30'
                                                                        : 'bg-white/10 text-white/70 border-white/15'
                                                        }`}
                                                    >
                                                        {tx.badge}
                                                    </span>
                                                )}
                                                {tx.needsReview && (
                                                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                                        Review
                                                    </span>
                                                )}
                                            </div>
                                            <div className="text-xs text-white/50 mt-0.5">
                                                {tx.category} · {tx.date}
                                            </div>
                                        </div>
                                        <span className="font-bold text-sm tabular-nums text-reddy shrink-0">
                                            -£{Math.abs(tx.amount).toFixed(2)}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
