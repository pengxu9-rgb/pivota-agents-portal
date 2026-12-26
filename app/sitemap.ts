import type { MetadataRoute } from 'next';
import { GUIDE_REVIEWED, GUIDE_URL } from '@/lib/agent-guide';

export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: GUIDE_URL, lastModified: GUIDE_REVIEWED }];
}
