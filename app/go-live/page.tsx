import { notFound } from 'next/navigation';
import { GO_LIVE_ENABLED } from '@/lib/features';
import GoLive from './GoLive';

export default function GoLivePage() {
  if (!GO_LIVE_ENABLED) notFound();
  return <GoLive />;
}
