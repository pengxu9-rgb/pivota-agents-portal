import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { GO_LIVE_ENABLED } from '@/lib/features';
import PublishedTerms from './PublishedTerms';

export const metadata: Metadata = { title: 'Pivota Partner Terms' };

// The public, immutable copy of a published partner-terms version (no login): GET /partner-terms/{version}.
export default async function PartnerTermsPage({ params }: { params: Promise<{ version: string }> }) {
  if (!GO_LIVE_ENABLED) notFound();
  const { version } = await params;
  if (!/^[A-Za-z0-9._-]{1,64}$/.test(version) || version.startsWith('placeholder-')) notFound();
  return <PublishedTerms version={version} />;
}
