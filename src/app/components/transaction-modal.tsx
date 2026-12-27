'use client';

import { debounce } from 'lodash';
import Image from 'next/image';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Database } from '@/types/supabase';
import type { TransferWithAccounts } from '@/types/supabase';
import MoneyInput from './money-input';
import Dropdown, { DropdownOption } from './dropdown';
import GroupedDropdown from './grouped-dropdown';
import { useAccounts } from '../hooks/useAccounts';
import { useCategories } from '../hooks/useCategories';
import { useGroups } from '../hooks/useGroups';
import { useVendors } from '../hooks/useVendors';
import { useTransactions } from '../hooks/useTransactions';
import { useAssignments } from '../hooks/useAssignments';
import { suggestCategory, resolveCategory } from '../utils/vendor-categories';
import { trackEvent } from '@/lib/analytics';
import { activeCategories, isCategoryArchived } from '@/lib/category-utils';
import { archiveCutoffMonth, calculateRolloverForCategory } from '@/lib/rollover';

type Transaction = Database['public']['Tables']['transactions']['Row'];

type Vendor = {
    id: string;
    name: string;
};

type TransactionModalProps = {
    transaction: Transaction | null;
    transfer?: TransferWithAccounts | null;
    isOpen: boolean;
    onClose: () => void;
    onSubmit: (transaction: {
        amount: number;
        date: string;
        vendor: string;
        description?: string;
        type: string;
        account_id: string;
        category_id?: string | null;
    }) => void;
    onSubmitSplit?: (payload: {
        date: string;
        vendor: string;
        type: string;
        account_id: string;
        description?: string;
        splits: Array<{ category_id: string; amount: number; description?: string }>;
    }) => void;
    onDelete: () => void;
    // Transfer props
    onSubmitTransfer?: (transfer: {
        from_account_id: string;
        to_account_id: string;
        amount: number;
        date: string;
        description?: string;
    }) => void;
    onUpdateTransfer?: (transfer: {
        from_account_id: string;
        to_account_id: string;
        amount: number;
        date: string;
        description?: string;
    }) => void;
    onDeleteTransfer?: () => void;
};

export default function TransactionModal({ transaction, transfer, isOpen, onClose, onSubmit, onSubmitSplit, onDelete, onSubmitTransfer, onUpdateTransfer, onDeleteTransfer }: TransactionModalProps) {
    // TanStack Query hooks for cached data
    const { data: cachedAccounts = [], isLoading: isAccountsLoading } = useAccounts();
    const { data: cachedCategories = [], isLoading: isCategoriesLoading } = useCategories();
    const { data: cachedGroups = [] } = useGroups();
    const { data: cachedVendors = [] } = useVendors();
    const { data: cachedTransactions = [] } = useTransactions();
    const { data: cachedAssignments = [] } = useAssignments();

    // Mode state - transaction or transfer
    const [mode, setMode] = useState<'transaction' | 'transfer'>('transaction');
    const isEditing = transaction !== null || transfer !== null;

    const [type, setType] = useState<string>('payment');
    const [amount, setAmount] = useState('');
    const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
    const [vendor, setVendor] = useState('');
    const [description, setDescription] = useState('');
    const [categoryId, setCategoryId] = useState('');
    const [accountId, setAccountId] = useState('');

    // Transfer-specific states
    const [fromAccountId, setFromAccountId] = useState('');
    const [toAccountId, setToAccountId] = useState('');

    // Split transaction state (available when adding a new payment)
    const [isSplit, setIsSplit] = useState(false);
    const [splitRows, setSplitRows] = useState<Array<{ category_id: string; amount: string; description: string }>>([
        { category_id: '', amount: '', description: '' },
        { category_id: '', amount: '', description: '' },
    ]);

    const [categoryRemaining, setCategoryRemaining] = useState<number | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const [isClosing, setIsClosing] = useState(false);
    const [vendorSuggestions, setVendorSuggestions] = useState<Vendor[]>([]);
    const [showSuggestions, setShowSuggestions] = useState(false);
    const [vendorInputFocused, setVendorInputFocused] = useState(false);
    const [similarVendorWarning, setSimilarVendorWarning] = useState<Vendor | null>(null);
    const [isCategoryAutoSuggested, setIsCategoryAutoSuggested] = useState(false);
    const vendorRef = useRef<HTMLDivElement>(null);
    const vendorInputRef = useRef<HTMLInputElement>(null);

    // Derive loading states from hooks
    const loadingCategories = isCategoriesLoading;
    const loadingAccounts = isAccountsLoading;

    // Map cached data to component format
    const accounts = useMemo(() =>
        cachedAccounts.map(a => ({ id: a.id, name: a.name, type: a.type, is_default: a.is_default })),
        [cachedAccounts]
    );

    const categories = useMemo(() => cachedCategories as any[], [cachedCategories]);
    const activeCategoryList = useMemo(() => activeCategories(categories), [categories]);
    const selectedArchivedCategory = useMemo(
        () => !isSplit && categoryId
            ? categories.find((category) => category.id === categoryId && isCategoryArchived(category))
            : null,
        [categories, categoryId, isSplit]
    );
    const groups = useMemo(() => cachedGroups as any[], [cachedGroups]);
    const allVendors = useMemo(() =>
        cachedVendors.map(v => ({ id: v.id, name: v.name })),
        [cachedVendors]
    );

    // Clear form when switching modes
    const clearForm = () => {
        setAmount('');
        setDate(new Date().toISOString().split('T')[0]);
        setDescription('');
        setVendor('');
        setCategoryId('');
        setAccountId('');
        setIsSplit(false);
        setSplitRows([
            { category_id: '', amount: '', description: '' },
            { category_id: '', amount: '', description: '' },
        ]);
        setFromAccountId('');
        setToAccountId('');
        setType('payment');
        setIsCategoryAutoSuggested(false);
    };

    // Handle mode toggle
    const handleModeToggle = (newMode: 'transaction' | 'transfer') => {
        if (newMode !== mode && !isEditing) {
            clearForm();
            setMode(newMode);
        }
    };

    // Set default account when modal opens and accounts are loaded
    useEffect(() => {
        if (isOpen && !transaction && !transfer && accounts.length > 0 && !accountId) {
            const defaultAccount = accounts.find(account => account.is_default === true);
            setAccountId(defaultAccount?.id || accounts[0].id);
        }
    }, [isOpen, transaction, transfer, accounts, accountId]);

    useEffect(() => {
        if (transaction) {
            setMode('transaction'); // Always transaction mode when editing
            setType(transaction.type || 'payment');
            setAmount((Math.abs(transaction.amount).toFixed(2)));
            setDate(transaction.date);
            setDescription(transaction.description ? transaction.description : '');
            setVendor(transaction.vendor);
            setCategoryId(transaction.category_id || '');
            setAccountId(transaction.account_id || '');
        } else if (transfer) {
            // Populate transfer for editing
            setMode('transfer');
            setAmount(Math.abs(transfer.amount).toString());
            setDate(transfer.date);
            setDescription(transfer.description || '');
            setFromAccountId(transfer.from_account_id);
            setToAccountId(transfer.to_account_id);
        } else {
            // Reset to transaction mode when creating new
            setMode('transaction');
            setType('payment');
            setAmount('');
            setDate(new Date().toISOString().split('T')[0]);
            setDescription('');
            setVendor('');
            setCategoryId('');
            setAccountId('');
            setFromAccountId('');
            setToAccountId('');
            setIsCategoryAutoSuggested(false);
        }
    }, [isOpen, transaction, transfer]);

    // Close suggestions when clicking outside
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (vendorRef.current && !vendorRef.current.contains(event.target as Node)) {
                setShowSuggestions(false);
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    // Debounced vendor search (local from cached vendors)
    const searchVendors = useCallback(
        debounce(async (searchTerm: string) => {
            if (!searchTerm.trim()) {
                setVendorSuggestions([]);
                return;
            }

            const filtered = allVendors
                .filter(vendor =>
                    vendor.name != "Starting Balance" &&
                    vendor.name.toLowerCase().includes(searchTerm.trim().toLowerCase())
                )
                .slice(0, 5);
            setVendorSuggestions(filtered);

        }, 50),
        [allVendors]
    );

    const handleVendorChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const value = e.target.value;
        setVendor(value);
        setShowSuggestions(true);
        searchVendors(value);

        // Detect a very close but non-exact match to an existing vendor name
        if (value.trim().length >= 3) {
            const trimmed = value.trim().toLowerCase();
            const similar = allVendors.find(v => {
                const vn = v.name.toLowerCase();
                if (vn === trimmed) return false; // exact match — autocomplete handles it
                if (vn === 'starting balance') return false;
                // Simple bigram similarity
                const getBigrams = (s: string) => { const set = new Set<string>(); for (let i = 0; i < s.length - 1; i++) set.add(s.slice(i, i + 2)); return set; };
                const ba = getBigrams(trimmed); const bb = getBigrams(vn);
                let intersection = 0; for (const b of ba) { if (bb.has(b)) intersection++; }
                const union = ba.size + bb.size - intersection;
                const score = union === 0 ? 0 : intersection / union;
                return score >= 0.75;
            });
            setSimilarVendorWarning(similar ?? null);

            // Auto-categorize via keyword engine only when this is a brand-new vendor
            // (no prior transactions for this name) and no category is set yet
            const hasHistory = cachedTransactions.some(
                t => t.vendor.toLowerCase() === trimmed
            );
            if (!hasHistory && !categoryId) {
                const suggestion = suggestCategory(value);
                if (suggestion) {
                    const match = resolveCategory(suggestion, activeCategoryList);
                    if (match) {
                        setCategoryId(match.id);
                        setIsCategoryAutoSuggested(true);
                    }
                }
            } else if (!hasHistory && isCategoryAutoSuggested) {
                // Vendor text changed — refresh the suggestion
                const suggestion = suggestCategory(value);
                if (suggestion) {
                    const match = resolveCategory(suggestion, activeCategoryList);
                    if (match) {
                        setCategoryId(match.id);
                    } else {
                        setCategoryId('');
                        setIsCategoryAutoSuggested(false);
                    }
                } else {
                    setCategoryId('');
                    setIsCategoryAutoSuggested(false);
                }
            }
        } else {
            setSimilarVendorWarning(null);
            // Clear auto-suggestion if input is too short
            if (isCategoryAutoSuggested) {
                setCategoryId('');
                setIsCategoryAutoSuggested(false);
            }
        }
    };

    // Calculate category remaining from cached data
    const calculateCategoryRemaining = useCallback((catId: string) => {
        if (!catId) {
            setCategoryRemaining(null);
            return;
        }

        try {
            const now = new Date();
            const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
            const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
            const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0);
            const startDate = `${firstDay.getFullYear()}-${String(firstDay.getMonth() + 1).padStart(2, '0')}-${String(firstDay.getDate()).padStart(2, '0')}`;
            const endDate = `${lastDay.getFullYear()}-${String(lastDay.getMonth() + 1).padStart(2, '0')}-${String(lastDay.getDate()).padStart(2, '0')}`;

            // Current month assignment
            const assignment = cachedAssignments.find(
                a => a.category_id === catId && a.month === currentMonth
            );

            // Current month spending
            const monthTransactions = cachedTransactions.filter(
                t => t.category_id === catId && t.type === 'payment' && t.date >= startDate && t.date <= endDate
            );
            const totalSpent = monthTransactions.reduce((sum, t) => sum + Math.abs(t.amount), 0);

            const category = categories.find(c => c.id === catId);
            if (isCategoryArchived(category)) {
                setCategoryRemaining(null);
                return;
            }

            const assigned = assignment?.assigned || 0;
            const rollover = calculateRolloverForCategory(
                catId,
                currentMonth,
                cachedAssignments,
                cachedTransactions,
                archiveCutoffMonth(category?.archived_at)
            );
            const remaining = assigned + rollover - totalSpent;
            setCategoryRemaining(remaining);
        } catch (error) {
            console.error('Error calculating category remaining:', error);
            setCategoryRemaining(null);
        }
    }, [cachedAssignments, cachedTransactions, categories]);

    // Update remaining amount when category changes
    useEffect(() => {
        if (type === 'payment' && categoryId) {
            calculateCategoryRemaining(categoryId);
        } else {
            setCategoryRemaining(null);
        }
    }, [categoryId, type, calculateCategoryRemaining]);

    const handleVendorSelect = (vendorName: string) => {
        setVendor(vendorName);
        setShowSuggestions(false);
        setSimilarVendorWarning(null);
        setIsCategoryAutoSuggested(false);
    };

    const selectVendor = (vendorName: string) => {
        setVendor(vendorName);
        setShowSuggestions(false);
        setSimilarVendorWarning(null);
        setIsCategoryAutoSuggested(false);

        // Find the most recent transaction for this vendor from cached data
        const vendorTransactions = cachedTransactions
            .filter(t => t.vendor === vendorName)
            .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

        if (vendorTransactions.length > 0) {
            const mostRecent = vendorTransactions[0];
            const recentCategoryIsActive = activeCategoryList.some(category => category.id === mostRecent.category_id);
            setCategoryId(recentCategoryIsActive ? (mostRecent.category_id ?? '') : '');

            // Check if the account from the transaction is still active
            const accountExists = accounts.find(acc => acc.id === mostRecent.account_id);
            if (accountExists) {
                setAccountId(mostRecent.account_id ?? '');
            } else {
                const defaultAccount = accounts.find(account => account.is_default === true);
                setAccountId(defaultAccount?.id || accounts[0]?.id || '');
            }
        }
    };

    // Prevent scrolling when modal is open
    useEffect(() => {
        if (isOpen) {
            document.body.style.overflow = 'hidden';
        } else {
            document.body.style.overflow = 'unset';
        }
        return () => {
            document.body.style.overflow = 'unset';
        };
    }, [isOpen]);

    if (!isOpen) return null;

    const handleClose = () => {
        onClose();
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const parsedAmount = parseFloat(amount);

        if (mode === 'transfer') {
            // Transfer validation and submission
            if (isNaN(parsedAmount) || parsedAmount <= 0) {
                alert('Please enter a valid amount');
                return;
            }
            if (!fromAccountId || !toAccountId) {
                alert('Please select both accounts');
                return;
            }
            if (fromAccountId === toAccountId) {
                alert('Cannot transfer to the same account');
                return;
            }

            const transferData = {
                from_account_id: fromAccountId,
                to_account_id: toAccountId,
                amount: parsedAmount,
                date,
                description: description || undefined,
            };

            // Check if editing or creating transfer
            if (transfer && onUpdateTransfer) {
                onUpdateTransfer(transferData);
                trackEvent('transfer_updated');
            } else if (onSubmitTransfer) {
                onSubmitTransfer(transferData);
                trackEvent('transfer_added');
            }
        } else if (isSplit && !transaction && type === 'payment' && onSubmitSplit) {
            if (!accountId) return;
            const cleanedSplits = splitRows
                .map((row) => ({
                    category_id: row.category_id,
                    amount: parseFloat(row.amount),
                    description: row.description.trim() || undefined,
                }))
                .filter((row) => row.category_id && !isNaN(row.amount) && row.amount > 0);

            if (cleanedSplits.length < 2) {
                alert('Enter at least 2 split categories with positive amounts.');
                return;
            }
            const splitSum = Math.round(cleanedSplits.reduce((s, r) => s + r.amount, 0) * 100) / 100;
            if (!isNaN(parsedAmount) && parsedAmount > 0 && Math.abs(splitSum - parsedAmount) > 0.01) {
                alert(`Split rows total ${splitSum.toFixed(2)}, which doesn't match ${parsedAmount.toFixed(2)}.`);
                return;
            }

            onSubmitSplit({
                date,
                vendor,
                type: 'payment',
                account_id: accountId,
                description: description || undefined,
                splits: cleanedSplits,
            });
            trackEvent('split_transaction_created', { legs: cleanedSplits.length });
        } else {
            // Transaction validation and submission
            if (type === 'payment' && !categoryId) return; // Prevent submission if no category selected for payments
            if (!accountId) return; // Prevent submission if no account selected
            if (transaction && selectedArchivedCategory) {
                const cutoffMonth = archiveCutoffMonth(selectedArchivedCategory.archived_at);
                if (cutoffMonth && date.slice(0, 7) > cutoffMonth) {
                    alert(`This category is archived. Transactions in it cannot be moved past ${cutoffMonth}.`);
                    return;
                }
            }

            const transactionData = {
                amount: type === 'payment' ? -Math.abs(parsedAmount) : Math.abs(parsedAmount),
                type: type || 'payment', // Ensure type is never undefined
                date,
                vendor,
                account_id: accountId,
                description: description || undefined,
                category_id: type === 'payment' ? categoryId : null // Only include category for payments
            };

            onSubmit(transactionData);

            if (transaction) {
                trackEvent('transaction_updated', {
                    transaction_type: type,
                    has_category: Boolean(transactionData.category_id),
                });
            } else {
                trackEvent('transaction_created', {
                    transaction_type: type,
                    has_category: Boolean(transactionData.category_id),
                    auto_suggested: isCategoryAutoSuggested,
                });
            }
        }

        // Reset form
        setAmount('');
        setVendor('');
        setDescription('');
        setDate(new Date().toISOString().split('T')[0]);
        setCategoryId('');
        setAccountId('');
        setIsSplit(false);
        setSplitRows([
            { category_id: '', amount: '', description: '' },
            { category_id: '', amount: '', description: '' },
        ]);
        setFromAccountId('');
        setToAccountId('');
        setIsSplit(false);
        setSplitRows([
            { category_id: '', amount: '', description: '' },
            { category_id: '', amount: '', description: '' },
        ]);
        handleClose();
    };

    const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
        if (e.target === e.currentTarget) {
            handleClose();
        }
    };

    return (
        <div
            className={`fixed inset-0 bg-black md:bg-black/50 backdrop-blur-sm z-[100] flex items-start md:items-center justify-center md:p-4 font-[family-name:var(--font-suse)] ${isClosing ? '' : 'animate-[fadeIn_0.2s_ease-out]'
                }`}
            onClick={handleBackdropClick}
        >
            <div
                className={`bg-white/[.03] md:rounded-lg border-b-4 w-full md:max-w-md md:p-6 min-h-[100dvh] md:min-h-0 ${isClosing ? 'animate-[slideOut_0.2s_ease-out]' : 'animate-[slideIn_0.2s_ease-out]'
                    }`}
            >
                <div className="flex justify-between items-center p-4 pt-[calc(env(safe-area-inset-top)+1rem)] md:p-0 md:mb-6 border-b border-white/[.15] md:border-0">
                    <div className="flex items-center gap-3">
                        <h2 className="text-xl font-bold">
                            {transaction ? "Edit Transaction" : transfer ? "Edit Transfer" : "New"}
                        </h2>

                        {!isEditing && (
                            <div className="flex gap-1 bg-white/[.05] rounded-lg p-1">
                                <button
                                    type="button"
                                    onClick={() => handleModeToggle('transaction')}
                                    className={`px-3 py-1 rounded-md text-sm font-medium transition-colors ${mode === 'transaction'
                                        ? 'bg-white/[.1] text-white'
                                        : 'text-white/60 hover:text-white/80'
                                        }`}
                                >
                                    Transaction
                                </button>
                                <button
                                    type="button"
                                    onClick={() => handleModeToggle('transfer')}
                                    className={`px-3 py-1 rounded-md text-sm font-medium transition-colors ${mode === 'transfer'
                                        ? 'bg-white/[.1] text-white'
                                        : 'text-white/60 hover:text-white/80'
                                        }`}
                                >
                                    Transfer
                                </button>
                            </div>
                        )}
                    </div>

                    <button
                        onClick={handleClose}
                        className="p-2 hover:bg-white/[.05] rounded-full transition-colors text-white"
                    >
                        <Image
                            src="/plus.svg"
                            alt="Close"
                            width={16}
                            height={16}
                            className="opacity-100 invert rotate-45"
                        />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="flex flex-col h-[calc(100dvh-4rem)] md:h-auto iphone-padding">
                    <div className="flex-1 space-y-4 overflow-y-auto p-4 md:p-0">
                        {mode === 'transaction' ? (
                            // TRANSACTION MODE
                            <>
                                <div className="grid grid-cols-2 gap-4 mb-6">
                                    <button
                                        type="button"
                                        onClick={() => setType('payment')}
                                        className={`p-3 rounded-lg border transition-colors ${type === 'payment'
                                            ? 'bg-reddy/20 border-reddy text-reddy'
                                            : 'bg-white/[.05] border-white/[.15] hover:bg-white/[.1]'
                                            }`}
                                    >
                                        Payment
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setType('income')}
                                        className={`p-3 rounded-lg border transition-colors ${type === 'income'
                                            ? 'bg-green/20 border-green text-green'
                                            : 'bg-white/[.05] border-white/[.15] hover:bg-white/[.1]'
                                            }`}
                                    >
                                        Income
                                    </button>
                                </div>

                                <div className="mb-6">
                                    <MoneyInput
                                        value={amount}
                                        onChange={(value) => setAmount(value)}
                                        placeholder="0.00"
                                        autoFocus={(transaction === null)}
                                        currencySymbol={true}
                                        onBlur={(transaction === null) ? () => {
                                            setTimeout(() => {
                                                vendorInputRef.current?.focus();
                                            }, 100);
                                        } : () => { }}
                                    />
                                </div>
                            </>
                        ) : (
                            // TRANSFER MODE
                            <>
                                <div className="mb-6">
                                    <label className="block text-sm text-white/50 mb-1">Amount</label>
                                    <MoneyInput
                                        value={amount}
                                        onChange={(value) => setAmount(value)}
                                        placeholder="0.00"
                                        autoFocus={true}
                                        currencySymbol={true}
                                    />
                                </div>

                                <div className="mb-4">
                                    <label className="block text-sm text-white/50 mb-1">From Account</label>
                                    <Dropdown
                                        options={accounts.map(acc => ({ value: acc.id, label: acc.name }))}
                                        value={fromAccountId}
                                        onChange={setFromAccountId}
                                        placeholder="Select account"
                                    />
                                </div>

                                <div className="mb-4">
                                    <label className="block text-sm text-white/50 mb-1">To Account</label>
                                    <Dropdown
                                        options={accounts.map(acc => ({ value: acc.id, label: acc.name }))}
                                        value={toAccountId}
                                        onChange={setToAccountId}
                                        placeholder="Select account"
                                    />
                                </div>
                            </>
                        )}

                        {/* Transaction-specific fields */}
                        {mode === 'transaction' && (
                            <>
                                <div ref={vendorRef} className="relative">
                                    <label className="block text-sm text-white/50 mb-0.5">Vendor</label>
                                    <input
                                        ref={vendorInputRef}
                                        type="text"
                                        required
                                        value={vendor}
                                        onChange={handleVendorChange}
                                        onFocus={() => {
                                            setVendorInputFocused(true);
                                            setShowSuggestions(true);
                                            if (vendor) searchVendors(vendor);
                                        }}
                                        placeholder="Shop"
                                        className="w-full p-2.5 rounded-lg bg-white/[.05] border border-white/[.15] focus:border-green focus:outline-none transition-colors"
                                    />
                                    {showSuggestions && vendorSuggestions.length > 0 && (
                                        <div className="absolute z-50 w-full mt-1 bg-white/[0.05]rounded-lg overflow-hidden shadow-lg">
                                            {vendorSuggestions.filter((suggestion) => suggestion.name != "Starting Balance")
                                                .map((suggestion) => (
                                                    <button
                                                        key={suggestion.id}
                                                        type="button"
                                                        onClick={() => selectVendor(suggestion.name)}
                                                        className="w-full px-4 py-2 text-left md:bg-black/0.6 bg-black/[0.9] hover:bg-green/[.5] hover:text-black transition-colors"
                                                    >
                                                        {suggestion.name}
                                                    </button>
                                                ))}
                                        </div>
                                    )}
                                    {/* Similar-vendor warning — shown when input closely resembles an existing vendor */}
                                    {similarVendorWarning && !showSuggestions && vendor.trim().toLowerCase() !== similarVendorWarning.name.toLowerCase() && (
                                        <div className="mt-1.5 flex items-center gap-2 px-2 py-1.5 rounded-md bg-yellow-500/10 border border-yellow-500/25 text-xs text-yellow-300/90">
                                            <svg width="12" height="12" viewBox="0 0 20 20" fill="currentColor" className="flex-shrink-0 text-yellow-400">
                                                <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                                            </svg>
                                            <span>
                                                Similar to existing vendor{' '}
                                                <button
                                                    type="button"
                                                    onClick={() => selectVendor(similarVendorWarning.name)}
                                                    className="font-semibold underline underline-offset-2 hover:text-yellow-200 transition-colors"
                                                >
                                                    "{similarVendorWarning.name}"
                                                </button>
                                                {' '}— use it?
                                            </span>
                                        </div>
                                    )}
                                </div>

                                {type === 'payment' && (
                                    <div>
                                        <div className="flex justify-between items-center mb-1">
                                            <label className={`block text-sm ${categoryRemaining && categoryRemaining < 0 ? 'text-reddy' : 'text-white/50'}`}>
                                                {isSplit ? 'Split Categories' : 'Category'}
                                            </label>
                                            <div className="flex items-center gap-2">
                                                {!isSplit && isCategoryAutoSuggested && (
                                                    <span className="flex items-center gap-1 text-xs text-white/30 select-none">
                                                        <svg width="10" height="10" viewBox="0 0 16 16" fill="none" className="flex-shrink-0">
                                                            <path d="M8 1v2M8 13v2M1 8h2M13 8h2M3.05 3.05l1.41 1.41M11.54 11.54l1.41 1.41M3.05 12.95l1.41-1.41M11.54 4.46l1.41-1.41" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                                                        </svg>
                                                        Auto-suggested
                                                    </span>
                                                )}
                                                {!transaction && onSubmitSplit && (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            const next = !isSplit;
                                                            setIsSplit(next);
                                                            if (next && categoryId && !splitRows[0].category_id) {
                                                                setSplitRows([
                                                                    { category_id: categoryId, amount: amount || '', description: '' },
                                                                    { category_id: '', amount: '', description: '' },
                                                                ]);
                                                            }
                                                        }}
                                                        className={`text-xs px-2 py-0.5 rounded-md border transition-colors ${
                                                            isSplit
                                                                ? 'bg-green/20 border-green/40 text-green font-semibold'
                                                                : 'bg-white/5 border-white/10 text-white/60 hover:text-white'
                                                        }`}
                                                    >
                                                        {isSplit ? 'Single Category' : 'Split Receipt'}
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                        {!isSplit ? (
                                            <GroupedDropdown
                                                required={type === 'payment' && !isSplit}
                                                value={categoryId}
                                                onChange={(val) => {
                                                    setCategoryId(val);
                                                    setIsCategoryAutoSuggested(false);
                                                }}
                                                options={[
                                                    ...activeCategoryList.map((category) => {
                                                        const group = groups.find(g => g.id === category.group);
                                                        return {
                                                            value: category.id,
                                                            label: category.name,
                                                            group: group?.name || 'Other'
                                                        };
                                                    }),
                                                    ...(selectedArchivedCategory ? [{
                                                        value: selectedArchivedCategory.id,
                                                        label: `${selectedArchivedCategory.name} (archived)`,
                                                        group: 'Archived'
                                                    }] : []),
                                                ]}
                                                placeholder={loadingCategories ? 'Loading categories...' : (activeCategoryList.length === 0 ? 'You have no active categories, go to onboarding' : 'Select a category')}
                                                disabled={loadingCategories || (activeCategoryList.length === 0 && !selectedArchivedCategory)}
                                                loading={loadingCategories}
                                                className={`${selectedArchivedCategory ? 'text-white/50' : ''} ${categoryRemaining && categoryRemaining < 0 ? 'text-reddy' : ''}`}
                                            />
                                        ) : (
                                            <div className="space-y-2 p-3 rounded-xl bg-white/[.03] border border-white/10">
                                                {splitRows.map((row, idx) => (
                                                    <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                                                        <div className="col-span-6">
                                                            <GroupedDropdown
                                                                required
                                                                value={row.category_id}
                                                                onChange={(val) => {
                                                                    setSplitRows((prev) =>
                                                                        prev.map((r, i) => (i === idx ? { ...r, category_id: val } : r))
                                                                    );
                                                                }}
                                                                options={activeCategoryList.map((category) => ({
                                                                    value: category.id,
                                                                    label: category.name,
                                                                    group: groups.find(g => g.id === category.group)?.name || 'Other',
                                                                }))}
                                                                placeholder="Category"
                                                            />
                                                        </div>
                                                        <div className="col-span-4">
                                                            <input
                                                                type="number"
                                                                step="0.01"
                                                                min="0.01"
                                                                required
                                                                value={row.amount}
                                                                onChange={(e) => {
                                                                    setSplitRows((prev) =>
                                                                        prev.map((r, i) => (i === idx ? { ...r, amount: e.target.value } : r))
                                                                    );
                                                                }}
                                                                placeholder="0.00"
                                                                className="w-full p-2.5 rounded-lg bg-white/[.05] border border-white/15 text-sm tabular-nums focus:border-green focus:outline-none"
                                                            />
                                                        </div>
                                                        <div className="col-span-2 flex justify-end">
                                                            {splitRows.length > 2 && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setSplitRows((prev) => prev.filter((_, i) => i !== idx))}
                                                                    className="p-2 text-red-400 hover:bg-red-500/15 rounded-lg text-xs"
                                                                    title="Remove split row"
                                                                >
                                                                    ✕
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>
                                                ))}
                                                {(() => {
                                                    const totalVal = parseFloat(amount) || 0;
                                                    const allocated = splitRows.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0);
                                                    const diff = Math.round((totalVal - allocated) * 100) / 100;
                                                    return (
                                                        <div className="flex items-center justify-between pt-2 border-t border-white/10 text-xs">
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    setSplitRows((prev) => [
                                                                        ...prev,
                                                                        {
                                                                            category_id: '',
                                                                            amount: diff > 0 ? diff.toFixed(2) : '',
                                                                            description: '',
                                                                        },
                                                                    ])
                                                                }
                                                                className="text-green hover:underline font-semibold"
                                                            >
                                                                + Add Split Row
                                                            </button>
                                                            <span className={Math.abs(diff) < 0.01 && allocated > 0 ? 'text-green font-semibold' : 'text-amber-300'}>
                                                                {totalVal > 0
                                                                    ? Math.abs(diff) < 0.01
                                                                        ? 'Balanced ✓'
                                                                        : diff > 0
                                                                            ? `${diff.toFixed(2)} left to assign`
                                                                            : `${Math.abs(diff).toFixed(2)} over total`
                                                                    : `Total: ${allocated.toFixed(2)}`}
                                                            </span>
                                                        </div>
                                                    );
                                                })()}
                                            </div>
                                        )}
                                    </div>
                                )}

                                <div>
                                    <label className="block text-sm text-white/50 mb-0.5">Account</label>
                                    <Dropdown
                                        required
                                        value={accountId}
                                        onChange={setAccountId}
                                        options={accounts.map((account): DropdownOption => ({
                                            value: account.id,
                                            label: account.name,
                                            subtitle: account.type,
                                        }))}
                                        placeholder={loadingAccounts ? 'Loading accounts...' : (accounts.length === 0 ? 'You have no accounts, go to onboarding' : 'Select an account')}
                                        disabled={loadingAccounts || accounts.length === 0}
                                        loading={loadingAccounts}
                                        icon="/bank.svg"
                                    />
                                </div>
                            </>
                        )}

                        {/* Shared fields - Date and Description */}
                        <div>
                            <label className="block text-sm text-white/50 mb-0.5">Date</label>
                            <input
                                type="date"
                                required
                                value={date}
                                onChange={(e) => setDate(e.target.value)}
                                className="w-full p-2.5 pr-5 rounded-lg bg-white/[.05] border border-white/[.15] focus:border-green focus:outline-none transition-colors"
                            />
                        </div>

                        <div>
                            <label className="block text-ms text-white/50 mb-0.5">Description {mode === 'transfer' ? '' : '(Optional)'}</label>
                            <textarea
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                placeholder={mode === 'transfer' ? 'Transfer note...' : 'Weekly groceries...'}
                                className="w-full p-2.5 rounded-lg bg-white/[.05] border border-white/[.15] focus:border-green focus:outline-none transition-colors resize-none h-16"
                            />
                        </div>
                    </div>

                    <div className="p-4 md:p-0 md:pt-4 border-t border-white/[.15] md:border-0">
                        <div className="flex gap-4">
                            <button
                                type="button"
                                onClick={() => {
                                    if (isDeleting) {
                                        setIsDeleting(false);
                                        if (transfer && onDeleteTransfer) {
                                            onDeleteTransfer();
                                        } else {
                                            onDelete();
                                        }
                                    } else {
                                        setIsDeleting(true);
                                    }
                                }}
                                className={`${(transaction || transfer) ? 'block' : 'hidden'} flex-1 py-4 ${isDeleting ? "bg-old-reddy" : "bg-reddy"} text-black font-medium rounded-lg hover:bg-old-reddy transition-colors`}
                            >
                                {isDeleting ? "Are you sure?" : "Delete"}
                            </button>
                            <button
                                type="submit"
                                className="flex-1 py-4 bg-green text-black font-medium rounded-lg hover:bg-green-dark transition-colors"
                            >
                                {(transaction || transfer) ? "Update" : "Add"}
                            </button>
                        </div>
                    </div>
                </form>
            </div>
        </div>
    );
}
