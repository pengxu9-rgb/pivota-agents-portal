import Link from 'next/link';

export default function AgentGuideLink() {
  return (
    <nav aria-label="Public documentation" className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm font-medium text-[var(--portal-accent)] [&_a]:underline [&_a]:underline-offset-4">
      <Link href="/agents">Agent quickstart</Link>
      <Link href="/reference/rest">REST API</Link>
      <Link href="/reference/webhooks">Webhooks</Link>
    </nav>
  );
}
