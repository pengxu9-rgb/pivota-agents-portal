import Link from 'next/link';

export default function PublicHeader({ current }: { current: string }) {
  return (
    <header className="border-b border-slate-200">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-10">
        <a href="https://pivota.cc/" className="flex items-center gap-2">
          <span aria-hidden className="pv-logo pv-logo--gradient pv-logo--md" />
          <span className="pv-wordmark pv-wordmark--sm">Pivota</span>
          <span className="ml-2 hidden border-l pl-4 text-sm text-slate-600 sm:inline">Developers</span>
        </a>
        <nav aria-label="Public documentation" className="order-last flex w-full flex-wrap gap-x-5 gap-y-2 text-sm font-medium md:order-none md:w-auto">
          {Object.entries({'/agents': 'Quickstart', '/reference/rest': 'REST API', '/reference/webhooks': 'Webhooks'}).map(([path, label]) => (
            <Link key={path} href={path} aria-current={path === current ? 'page' : undefined}
              className="border-b-2 border-transparent py-1 text-slate-600 hover:text-[var(--portal-accent)] aria-[current=page]:border-[var(--portal-accent)] aria-[current=page]:text-[var(--portal-accent)]">{label}</Link>
          ))}
        </nav>
        <div className="flex items-center gap-3 text-sm font-medium">
          <Link href="/login" className="hover:underline">Sign in</Link>
          <Link href="/signup" className="rounded-lg border border-[var(--portal-border-strong)] px-2 py-2 hover:bg-slate-50">Register agent</Link>
        </div>
      </div>
    </header>
  );
}
