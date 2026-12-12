import type { MetadataRoute } from 'next';
import { siteUrl } from './site-metadata';

export default function sitemap(): MetadataRoute.Sitemap {
    const paths = [
        '/', '/about', '/learn', '/updates', '/terms', '/docs',
        '/docs/zero-based-budgeting', '/docs/getting-started', '/docs/first-budget',
        '/docs/mcp', '/docs/budget-management', '/docs/transactions',
    ];
    return paths.map(path => ({ url: siteUrl + path }));
}
