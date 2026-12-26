import type { MetadataRoute } from 'next';
import { PORTAL_ORIGIN } from '@/lib/developer-journey';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/api/', '/api-keys', '/api-usage', '/analytics', '/channels', '/dashboard', '/debug-orders',
        '/docs', '/earnings', '/endpoints', '/forgot-password', '/go-live', '/integration', '/logs',
        '/merchants', '/onboarding', '/orders', '/payouts', '/protocols', '/reset-password',
        '/revenue', '/sandbox', '/settings', '/wallet', '/webhooks',
      ],
    },
    sitemap: PORTAL_ORIGIN + '/sitemap.xml',
  };
}
