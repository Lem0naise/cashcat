import { Suspense } from 'react';
import OAuthConsentClient from './consent-client';

export const metadata = {
    title: 'Authorize AI Client | CashCat',
    description: 'Approve or deny an OAuth 2.1 MCP connection to your CashCat budget.',
};

export default function OAuthConsentPage() {
    return (
        <Suspense
            fallback={
                <div className="min-h-screen bg-background flex items-center justify-center text-white/70">
                    Loading authorization request…
                </div>
            }
        >
            <OAuthConsentClient />
        </Suspense>
    );
}
