'use client';

import { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { trackEvent } from '@/lib/analytics';
import { useAccounts } from '@/app/hooks/useAccounts';
import { useCategories } from '@/app/hooks/useCategories';
import { useGroups } from '@/app/hooks/useGroups';
import {
    advanceRecurringDateClient,
    useCreateRecurring,
    useDeleteRecurring,
    usePostRecurringOccurrences,
    useRecurringTransactions,
    useUpdateRecurring,
    type RecurringWithDetails,
} from '@/app/hooks/useRecurring';
import type { RecurringFrequency } from '@/types/supabase';
import Dropdown from './dropdown';
import GroupedDropdown from './grouped-dropdown';
import MoneyInput from './money-input';
import { activeCategories } from '@/lib/category-utils';

const FREQUENCY_LABELS: Record<RecurringFrequency, string> = {
    daily: 'Daily',
    weekly: 'Weekly',
    biweekly: 'Every 2 Weeks',
    monthly: 'Monthly',
    quarterly: 'Quarterly',
    yearly: 'Yearly',
    once: 'One-Time Scheduled',
};

interface RecurringModalProps {
    isOpen: boolean;
    onClose: () => void;
    formatAmount: (amount: number) => string;
}

export default function RecurringModal({ isOpen, onClose, formatAmount }: RecurringModalProps) {
    const { data: schedules = [], isLoading } = useRecurringTransactions();
    const { data: accounts = [] } = useAccounts();
    const { data: categories = [] } = useCategories();
    const { data: groups = [] } = useGroups();
    const activeCategoryList = useMemo(() => activeCategories(categories as any[]), [categories]);

    const createMutation = useCreateRecurring();
    const updateMutation = useUpdateRecurring();
    const deleteMutation = useDeleteRecurring();
    const postMutation = usePostRecurringOccurrences();

    const [showCreateForm, setShowCreateForm] = useState(false);
    const [type, setType] = useState<'payment' | 'income'>('payment');
    const [vendor, setVendor] = useState('');
    const [amount, setAmount] = useState('');
    const [frequency, setFrequency] = useState<RecurringFrequency>('monthly');
    const [nextDate, setNextDate] = useState(new Date().toISOString().slice(0, 10));
    const [endDate, setEndDate] = useState('');
    const [categoryId, setCategoryId] = useState('');
    const [accountId, setAccountId] = useState('');
    const [description, setDescription] = useState('');
    const [autoPost, setAutoPost] = useState(false);

    const today = new Date().toISOString().slice(0, 10);

    const { dueList, upcomingList, pausedList } = useMemo(() => {
        const due: RecurringWithDetails[] = [];
        const upcoming: RecurringWithDetails[] = [];
        const paused: RecurringWithDetails[] = [];
        for (const item of schedules) {
            if (!item.is_active) paused.push(item);
            else if (item.next_date <= today) due.push(item);
            else upcoming.push(item);
        }
        return { dueList: due, upcomingList: upcoming, pausedList: paused };
    }, [schedules, today]);

    if (!isOpen) return null;

    const defaultAccountId = accounts.find((a) => a.is_default)?.id || accounts[0]?.id || '';

    const resetForm = () => {
        setType('payment');
        setVendor('');
        setAmount('');
        setFrequency('monthly');
        setNextDate(today);
        setEndDate('');
        setCategoryId('');
        setAccountId(defaultAccountId);
        setDescription('');
        setAutoPost(false);
    };

    const handleCreate = async (e: React.FormEvent) => {
        e.preventDefault();
        const parsedAmount = parseFloat(amount);
        if (!vendor.trim() || Number.isNaN(parsedAmount) || parsedAmount <= 0) {
            toast.error('Enter a valid vendor and amount');
            return;
        }
        if (type === 'payment' && !categoryId) {
            toast.error('Choose a category for recurring payments');
            return;
        }

        try {
            await createMutation.mutateAsync({
                vendor: vendor.trim(),
                amount: parsedAmount,
                type,
                category_id: type === 'payment' ? categoryId : null,
                account_id: accountId || defaultAccountId || null,
                frequency,
                next_date: nextDate,
                end_date: endDate || null,
                description: description.trim() || null,
                auto_post: autoPost,
            });
            trackEvent('recurring_created', { frequency, type, auto_post: autoPost });
            toast.success('Scheduled transaction saved');
            resetForm();
            setShowCreateForm(false);
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Failed to save schedule');
        }
    };

    const handlePost = async (items: RecurringWithDetails[]) => {
        try {
            const res = await postMutation.mutateAsync(items);
            trackEvent('recurring_posted', { count: res.postedCount });
            toast.success(`Posted ${res.postedCount} scheduled transaction${res.postedCount === 1 ? '' : 's'}`);
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Failed to post scheduled transaction');
        }
    };

    const handleSkip = async (item: RecurringWithDetails) => {
        const next = advanceRecurringDateClient(item.next_date, item.frequency);
        try {
            if (!next || (item.end_date && next > item.end_date)) {
                await updateMutation.mutateAsync({ id: item.id, updates: { is_active: false } });
                trackEvent('recurring_skipped', { completed: true });
                toast.success('Skipped final occurrence (schedule completed)');
            } else {
                await updateMutation.mutateAsync({ id: item.id, updates: { next_date: next } });
                trackEvent('recurring_skipped', { completed: false });
                toast.success(`Skipped, next due ${next}`);
            }
        } catch {
            toast.error('Failed to skip occurrence');
        }
    };

    const handleToggleActive = async (item: RecurringWithDetails) => {
        if (!item.is_active && item.category?.is_archived) {
            toast.error('Restore the category or choose another one before resuming this schedule');
            return;
        }
        try {
            await updateMutation.mutateAsync({ id: item.id, updates: { is_active: !item.is_active } });
            toast.success(item.is_active ? 'Schedule paused' : 'Schedule resumed');
        } catch {
            toast.error('Failed to update schedule');
        }
    };

    const handleDelete = async (item: RecurringWithDetails) => {
        if (!confirm(`Delete recurring rule for "${item.vendor}"? Past posted transactions stay untouched.`)) return;
        try {
            await deleteMutation.mutateAsync(item.id);
            trackEvent('recurring_deleted', { frequency: item.frequency });
            toast.success('Recurring rule deleted');
        } catch {
            toast.error('Failed to delete rule');
        }
    };

    const renderRow = (item: RecurringWithDetails, isDue: boolean) => (
        <div
            key={item.id}
            className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                isDue
                    ? 'bg-green/[.07] border-green/30'
                    : item.is_active
                        ? 'bg-white/[.03] border-white/10'
                        : 'bg-white/[.02] border-white/5 opacity-60'
            }`}
        >
            <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-sm text-white truncate">{item.vendor}</span>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/10 text-white/75">
                        {FREQUENCY_LABELS[item.frequency]}
                    </span>
                    {item.auto_post && (
                        <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-green/20 text-green">
                            Auto
                        </span>
                    )}
                </div>
                <div className="text-xs text-white/55 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className={item.category?.is_archived ? 'text-white/35' : ''}>
                        {item.category?.name || (item.type === 'income' ? 'Income' : 'Uncategorized')}
                        {item.category?.is_archived ? ' (archived)' : ''}
                    </span>
                    {item.account?.name && <span>· {item.account.name}</span>}
                    <span className={isDue ? 'text-green font-semibold' : ''}>
                        · Next: {item.next_date}
                    </span>
                </div>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                <span
                    className={`font-bold text-sm tabular-nums mr-1 ${
                        item.amount < 0 ? 'text-reddy' : 'text-green'
                    }`}
                >
                    {formatAmount(item.amount)}
                </span>
                {item.is_active && (
                    <>
                        <button
                            onClick={() => handlePost([item])}
                            disabled={postMutation.isPending}
                            className="px-2.5 py-1 rounded-lg bg-green text-black font-bold text-xs hover:bg-green-dark disabled:opacity-50"
                        >
                            Post
                        </button>
                        <button
                            onClick={() => handleSkip(item)}
                            className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-white/80 text-xs border border-white/10"
                        >
                            Skip
                        </button>
                    </>
                )}
                <button
                    onClick={() => handleToggleActive(item)}
                    disabled={!item.is_active && !!item.category?.is_archived}
                    className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-white/60 text-xs disabled:opacity-40 disabled:cursor-not-allowed"
                    title={
                        !item.is_active && item.category?.is_archived
                            ? 'Restore the category to resume'
                            : item.is_active ? 'Pause' : 'Resume'
                    }
                >
                    {item.is_active ? 'Pause' : 'Resume'}
                </button>
                <button
                    onClick={() => handleDelete(item)}
                    className="px-2 py-1 rounded-lg hover:bg-red-500/15 text-red-400 text-xs"
                    title="Delete rule"
                >
                    Delete
                </button>
            </div>
        </div>
    );

    return (
        <div
            onClick={(e) => {
                if (e.target === e.currentTarget) onClose();
            }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm font-[family-name:var(--font-suse)]"
        >
            <div className="bg-[#15181c] border border-white/15 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
                {/* Header */}
                <div className="p-5 border-b border-white/10 flex items-center justify-between gap-3">
                    <div>
                        <h2 className="text-xl font-bold text-white">Recurring &amp; Scheduled Transactions</h2>
                        <p className="text-xs text-white/55 mt-0.5">
                            Automate rent, salary, bills, and future scheduled items — also manageable via MCP.
                        </p>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-2 rounded-lg text-white/60 hover:text-white hover:bg-white/10"
                        aria-label="Close"
                    >
                        ✕
                    </button>
                </div>

                {/* Body */}
                <div className="p-5 overflow-y-auto flex-1 space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                            onClick={() => {
                                if (!showCreateForm) setAccountId(defaultAccountId);
                                setShowCreateForm((v) => !v);
                            }}
                            className="px-4 py-2 rounded-xl bg-green text-black font-bold text-sm hover:bg-green-dark transition-colors"
                        >
                            {showCreateForm ? 'Cancel New Rule' : '+ Add Recurring / Scheduled'}
                        </button>
                        {dueList.length > 0 && (
                            <button
                                onClick={() => handlePost(dueList)}
                                disabled={postMutation.isPending}
                                className="px-4 py-2 rounded-xl bg-green/20 text-green border border-green/40 font-bold text-sm hover:bg-green/30 transition-colors"
                            >
                                Post All Due ({dueList.length})
                            </button>
                        )}
                    </div>

                    {showCreateForm && (
                        <form
                            onSubmit={handleCreate}
                            className="p-4 rounded-xl bg-white/[.04] border border-white/10 space-y-3"
                        >
                            <div className="grid grid-cols-2 gap-2">
                                <button
                                    type="button"
                                    onClick={() => setType('payment')}
                                    className={`py-2 rounded-lg text-sm font-semibold border ${
                                        type === 'payment'
                                            ? 'bg-reddy/20 border-reddy text-reddy'
                                            : 'bg-white/5 border-white/10 text-white/60'
                                    }`}
                                >
                                    Payment / Bill
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setType('income')}
                                    className={`py-2 rounded-lg text-sm font-semibold border ${
                                        type === 'income'
                                            ? 'bg-green/20 border-green text-green'
                                            : 'bg-white/5 border-white/10 text-white/60'
                                    }`}
                                >
                                    Income / Salary
                                </button>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs text-white/55 mb-1">Vendor / Payee</label>
                                    <input
                                        type="text"
                                        required
                                        value={vendor}
                                        onChange={(e) => setVendor(e.target.value)}
                                        placeholder="e.g. Landlord, Spotify, Salary"
                                        className="w-full p-2.5 rounded-lg bg-white/[.05] border border-white/15 text-sm focus:border-green focus:outline-none"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs text-white/55 mb-1">Amount</label>
                                    <MoneyInput
                                        value={amount}
                                        onChange={setAmount}
                                        placeholder="0.00"
                                        currencySymbol={true}
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs text-white/55 mb-1">Frequency</label>
                                    <select
                                        value={frequency}
                                        onChange={(e) => setFrequency(e.target.value as RecurringFrequency)}
                                        className="w-full p-2.5 rounded-lg bg-[#1c2026] border border-white/15 text-sm text-white focus:border-green focus:outline-none"
                                    >
                                        {(Object.keys(FREQUENCY_LABELS) as RecurringFrequency[]).map((f) => (
                                            <option key={f} value={f}>
                                                {FREQUENCY_LABELS[f]}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-xs text-white/55 mb-1">Next Due Date</label>
                                    <input
                                        type="date"
                                        required
                                        value={nextDate}
                                        onChange={(e) => setNextDate(e.target.value)}
                                        className="w-full p-2.5 rounded-lg bg-white/[.05] border border-white/15 text-sm focus:border-green focus:outline-none"
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                {type === 'payment' && (
                                    <div>
                                        <label className="block text-xs text-white/55 mb-1">Category</label>
                                        <GroupedDropdown
                                            required
                                            value={categoryId}
                                            onChange={setCategoryId}
                                            options={activeCategoryList.map((c: any) => ({
                                                value: c.id,
                                                label: c.name,
                                                group: groups.find((g: any) => g.id === c.group)?.name || 'Other',
                                            }))}
                                            placeholder="Select category"
                                        />
                                    </div>
                                )}
                                <div>
                                    <label className="block text-xs text-white/55 mb-1">Account</label>
                                    <Dropdown
                                        required
                                        value={accountId || defaultAccountId}
                                        onChange={setAccountId}
                                        options={accounts.map((a) => ({
                                            value: a.id,
                                            label: a.name,
                                            subtitle: a.type,
                                        }))}
                                        placeholder="Select account"
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs text-white/55 mb-1">Note (Optional)</label>
                                    <input
                                        type="text"
                                        value={description}
                                        onChange={(e) => setDescription(e.target.value)}
                                        placeholder="Optional memo"
                                        className="w-full p-2.5 rounded-lg bg-white/[.05] border border-white/15 text-sm focus:border-green focus:outline-none"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs text-white/55 mb-1">End Date (Optional)</label>
                                    <input
                                        type="date"
                                        value={endDate}
                                        onChange={(e) => setEndDate(e.target.value)}
                                        className="w-full p-2.5 rounded-lg bg-white/[.05] border border-white/15 text-sm focus:border-green focus:outline-none"
                                    />
                                </div>
                            </div>

                            <label className="flex items-center gap-2 text-xs text-white/75 cursor-pointer pt-1">
                                <input
                                    type="checkbox"
                                    checked={autoPost}
                                    onChange={(e) => setAutoPost(e.target.checked)}
                                    className="rounded accent-green"
                                />
                                Auto-post when due when I open CashCat (otherwise show in Due banner for 1-click approval)
                            </label>

                            <div className="flex justify-end pt-2">
                                <button
                                    type="submit"
                                    disabled={createMutation.isPending}
                                    className="px-5 py-2 rounded-lg bg-green text-black font-bold text-sm hover:bg-green-dark disabled:opacity-50"
                                >
                                    {createMutation.isPending ? 'Saving…' : 'Save Schedule'}
                                </button>
                            </div>
                        </form>
                    )}

                    {isLoading ? (
                        <div className="text-sm text-white/50 text-center py-8">Loading schedules…</div>
                    ) : schedules.length === 0 ? (
                        <div className="text-center py-10 px-4 rounded-xl bg-white/[.02] border border-white/5">
                            <p className="text-white/75 font-semibold mb-1">No recurring or scheduled transactions yet</p>
                            <p className="text-xs text-white/50 max-w-md mx-auto">
                                Add your rent, salary, council tax, or subscriptions here — or just tell Claude/ChatGPT to create them via MCP.
                            </p>
                        </div>
                    ) : (
                        <div className="space-y-5">
                            {dueList.length > 0 && (
                                <div className="space-y-2">
                                    <h3 className="text-xs font-bold uppercase tracking-wider text-green">
                                        Due Now ({dueList.length})
                                    </h3>
                                    {dueList.map((item) => renderRow(item, true))}
                                </div>
                            )}
                            {upcomingList.length > 0 && (
                                <div className="space-y-2">
                                    <h3 className="text-xs font-bold uppercase tracking-wider text-white/50">
                                        Upcoming ({upcomingList.length})
                                    </h3>
                                    {upcomingList.map((item) => renderRow(item, false))}
                                </div>
                            )}
                            {pausedList.length > 0 && (
                                <div className="space-y-2">
                                    <h3 className="text-xs font-bold uppercase tracking-wider text-white/35">
                                        Paused / Completed ({pausedList.length})
                                    </h3>
                                    {pausedList.map((item) => renderRow(item, false))}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
