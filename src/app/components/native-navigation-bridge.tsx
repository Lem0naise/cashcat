'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Capacitor } from '@capacitor/core';

export default function NativeNavigationBridge() {
    const router = useRouter();

    useEffect(() => {
        if (!Capacitor.isNativePlatform()) return;

        const handler = (e: Event) => {
            const detail = (e as CustomEvent).detail;
            if (detail?.path) {
                router.push(detail.path);
            }
        };

        window.addEventListener('cashcat:navigate', handler);
        return () => window.removeEventListener('cashcat:navigate', handler);
    }, [router]);

    return null;
}
