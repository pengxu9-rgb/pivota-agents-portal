import Link from 'next/link';

export default function AgentGuideLink() {
  return (
    <Link href="/agents" className="mt-3 inline-block text-sm font-medium text-[var(--portal-accent)] underline underline-offset-4 hover:text-[var(--portal-accent-strong)]">
      Try the agent guide without a key
    </Link>
  );
}
