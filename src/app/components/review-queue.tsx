'use client';

import { useEffect, useRef, useState } from 'react';
import type { TransactionWithDetails } from '../hooks/useTransactions';
import { useCategories } from '../hooks/useCategories';
import { createClient } from '../utils/supabase';
import { reviewBatch } from '../utils/review';
import { formatCurrency } from './charts/utils';
import { trackEvent } from '@/lib/analytics';
import { activeCategories } from '@/lib/category-utils';

export default function ReviewQueue({ rows, onClose }: { rows: TransactionWithDetails[]; onClose: () => void }) {
    const dialog = useRef<HTMLDialogElement>(null);
    const { data: categories = [], isError, isLoading } = useCategories();
    const activeCategoryList = activeCategories(categories as any[]);
    const [queue, setQueue] = useState(rows);
    const [selection, setSelection] = useState<string>();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [skipped, setSkipped] = useState(0);
    const current = queue[0];

    useEffect(() => {
        const element = dialog.current!;
        element.showModal();
        return () => element.close();
    }, []);

    const changed = selection !== undefined && selection !== (current?.category_id || '');
    const { categoryId, matches } = reviewBatch(queue, selection);
    const categoryName = categories.find(cat => cat.id === categoryId)?.name ?? current?.categories?.name;
    const vendor = current?.vendors?.name || current?.vendor || 'Unknown vendor';

    function advance(ids: string[]) {
        const done = new Set(ids);
        const remaining = queue.filter(row => !done.has(row.id));
        if (!remaining.length) trackEvent('review_session_finished');
        setQueue(remaining);
        setSelection(undefined);
        setError('');
    }

    async function save(all: boolean) {
        setBusy(true);
        try {
            const { data, error } = await createClient().rpc('review_transactions', {
                p_current: current.id,
                p_ids: all ? matches : [],
                p_category: all || changed ? categoryId! : null,
            });
            if (error) throw error;
            const updated = data ?? [];
            if (!updated.includes(current.id)) {
                advance([current.id]);
                return;
            }
            trackEvent('review_saved', { corrected: changed, batch: all, count: updated.length });
            advance([current.id, ...updated]);
        } catch {
            setError('Could not save your review. Please try again.');
            trackEvent('review_save_failed');
        } finally {
            setBusy(false);
        }
    }

    const primary = 'w-full rounded-xl bg-green px-4 py-3 font-semibold text-black disabled:opacity-50';
    return (
        <dialog ref={dialog} aria-labelledby="review-heading" onCancel={event => {
            event.preventDefault();
            if (!busy) onClose();
        }} className="m-auto w-[min(92vw,26rem)] rounded-2xl border border-white/10 bg-[#151827] p-5 text-white shadow-xl backdrop:bg-black/70">
            <div className="flex items-center justify-between text-sm">
                <h2 id="review-heading" aria-live="polite">Review · {queue.length} remaining</h2>
                <button disabled={busy} onClick={onClose} className="p-2 text-white/70">Close</button>
            </div>
            {current ? <fieldset disabled={busy} className="mt-4 min-w-0 space-y-4 text-sm">
                <div aria-live="polite" className="break-words">
                    <p className="text-lg font-semibold">{vendor}</p>
                    <p className="my-1 text-3xl font-bold">{formatCurrency(current.amount)}</p>
                    <p className="text-white/65">{current.date} · {current.accounts?.name} · {current.type}{current.split_group_id && ' · Split'}</p>
                    {current.description && <p className="mt-2">{current.description}</p>}
                </div>
                {current.type === 'payment' && <label className="block">Is this category correct?
                    <select disabled={isLoading || isError} className="mt-2 w-full rounded-xl bg-slate-800 p-3" value={selection ?? current.category_id ?? ''}
                        onChange={event => setSelection(event.target.value)}>
                        <option value="" disabled={!!current.category_id}>Uncategorised</option>
                        {current.category_id && !activeCategoryList.some(cat => cat.id === current.category_id) &&
                            <option value={current.category_id} disabled>
                                {current.categories?.name || 'Current category'} (archived)
                            </option>}
                        {activeCategoryList.map(cat => <option key={cat.id} value={cat.id}>{cat.groups?.name && cat.groups.name + ' / '}{cat.name}</option>)}
                    </select>
                    {isError && <span role="alert">Couldn't load categories. Reopen review to retry.</span>}
                </label>}
                {matches.length > 0 && <>
                    <p>Use {categoryName || 'this category'} for all {matches.length + 1} pending {vendor} payments? This replaces their assigned categories.</p>
                    <button disabled={isLoading || isError} className={primary} onClick={() => save(true)}>
                        {busy ? 'Saving…' : `Apply and review all ${matches.length + 1}`}
                    </button>
                </>}
                <button disabled={current.type === 'payment' && (isLoading || isError)} className={matches.length ? 'w-full rounded-xl border border-white/20 p-3' : primary}
                    onClick={() => save(false)}>
                    {busy ? 'Saving…' : matches.length ? 'Just this one' : changed ? 'Save and continue' : 'Confirm and continue'}
                </button>
                {error && <p role="alert" className="text-red-300">{error}</p>}
                <button className="w-full py-2 text-white/70" onClick={() => {
                    setSkipped(skipped + 1);
                    advance([current.id]);
                    trackEvent('review_skipped');
                }}>Skip for now</button>
            </fieldset> : <div className="mt-5 space-y-5">
                <p>{skipped ? `Saved your reviews. ${skipped} left for later.` : 'All caught up.'}</p>
                <button className={primary} onClick={onClose}>Done</button>
            </div>}
        </dialog>
    );
}
