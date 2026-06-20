'use client';

import dynamic from 'next/dynamic';

const TransactionsContent = dynamic(() => import('./transactions-content'), {
    loading: () => (
        <div className="flex flex-col justify-center items-center min-h-[60vh] gap-3">
            <div className="w-6 h-6 border-2 border-green border-t-transparent rounded-full animate-spin" />
            <p className="text-white/40 text-sm">Loading transactions...</p>
        </div>
    ),
});

export default function TransactionsPage() {
    return <TransactionsContent />;
}
