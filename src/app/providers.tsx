'use client';

import { useState, useEffect } from 'react';
import { QueryClient } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { Persister } from '@tanstack/react-query-persist-client';


export function Providers({ children }: { children: React.ReactNode }) {
    const [persister, setPersister] = useState<Persister | undefined>(undefined);

    const [queryClient] = useState(
        () =>
            new QueryClient({
                defaultOptions: {
                    queries: {
                        staleTime: 1000 * 60 * 10,
                        gcTime: 1000 * 60 * 60 * 24 * 365,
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

    useEffect(() => {
        setPersister(createAsyncStoragePersister({
            storage: {
                getItem: async (key) => window.localStorage.getItem(key),
                setItem: async (key, value) => window.localStorage.setItem(key, value),
                removeItem: async (key) => window.localStorage.removeItem(key),
            },
            key: 'cashcat-query-cache',
        }));
    }, []);

    if (!persister) {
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
                queryClient.resumePausedMutations();
            }}
        >
            {children}
            <ReactQueryDevtools initialIsOpen={false} />
        </PersistQueryClientProvider>
    );
}
