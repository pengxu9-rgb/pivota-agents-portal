import { PORTAL_ORIGIN } from '@/lib/developer-journey';
import type { MetadataRoute } from 'next';
import { GUIDE_REVIEWED, GUIDE_URL } from '@/lib/agent-guide';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: GUIDE_URL, lastModified: GUIDE_REVIEWED },
    { url: PORTAL_ORIGIN + '/reference/rest', lastModified: '2026-12-27' },
    { url: PORTAL_ORIGIN + '/reference/webhooks', lastModified: '2026-12-27' },
  ];
}
