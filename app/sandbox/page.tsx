import { notFound } from 'next/navigation';
import { SANDBOX_ENABLED } from '@/lib/features';
import Sandbox from './Sandbox';

export default function SandboxPage() {
  if (!SANDBOX_ENABLED) notFound();
  return <Sandbox />;
}
