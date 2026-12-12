'use client';

import { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { QueryClient } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';

export function Providers({ children }: { children: React.ReactNode }) {
    const [isClient, setIsClient] = useState(false);
    const pathname = usePathname();

    const [queryClient] = useState(
        () =>
            new QueryClient({
                defaultOptions: {
                    queries: {
                        staleTime: 1000 * 60 * 10, // 10 minutes - data is fresh for 10 min
                        gcTime: 1000 * 60 * 60 * 24 * 365, // Never garbage collect - keep in cache indefinitely for offline support
                        retry: 3,
                        refetchOnWindowFocus: false,
                        networkMode: 'offlineFirst',
                    },
                    mutations: {
                        networkMode: 'offlineFirst',
                    },
                },
            })
    );

    useEffect(() => setIsClient(true), []);

    // The storage callbacks run in the browser after mount. Keep the homepage
    // in the initial HTML without changing the app's client-only startup.
    const [persister] = useState(() => createAsyncStoragePersister({
        storage: {
            getItem: async (key) => {
                const res = window.localStorage.getItem(key);
                return res;
            },
            setItem: async (key, value) => {
                window.localStorage.setItem(key, value);
            },
            removeItem: async (key) => {
                window.localStorage.removeItem(key);
            },
        },
        key: 'cashcat-query-cache',
    }));

    if (!isClient && pathname !== '/') {
        return <div className="min-h-screen bg-black" />;
    }

    return (
        <PersistQueryClientProvider
            client={queryClient}
            persistOptions={{
                persister,
                dehydrateOptions: {
                    shouldDehydrateQuery: (query) => query.state.status === 'success',
                },
            }}
            onSuccess={() => {
                queryClient.resumePausedMutations().then(() => {
                    queryClient.invalidateQueries();
                });
            }}
        >
            {children}
            {isClient && <ReactQueryDevtools initialIsOpen={false} />}
        </PersistQueryClientProvider>
    );
}
