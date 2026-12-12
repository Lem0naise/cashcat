import type { Metadata } from 'next';

export const siteUrl = 'https://cashcat.app';
export const title = 'CashCat | Free, Open-Source Zero-Based Budgeting App';
export const description = 'Plan your budget, import bank statements and track spending without linking a bank account. Connect Claude or ChatGPT to CashCat with MCP for free.';
const image = {
    url: siteUrl + '/media/cashcat-budget.png',
    width: 1200,
    height: 630,
    type: 'image/png',
    alt: 'CashCat zero-based budgeting for you and your AI. A sample budget with every pound assigned.',
};

export const siteMetadata: Metadata = {
    title,
    description,
    openGraph: {
        title, description, siteName: 'CashCat', locale: 'en_GB',
        type: 'website', images: [image],
    },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
};
