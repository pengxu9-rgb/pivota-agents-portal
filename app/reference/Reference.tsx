import { FileJson2 } from 'lucide-react';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import PublicHeader from '@/components/portal/PublicHeader';
import { PORTAL_ORIGIN } from '@/lib/developer-journey';

const pages = {
  rest: {
    title: 'REST API',
    description: 'Find merchants, check a hosted payment link order and browse the public API specification.',
    data: '/developers/openapi.json',
    label: 'OpenAPI JSON',
  },
  webhooks: {
    title: 'Webhooks',
    description: 'Choose between polling and signed events. Inspect example payloads and verify a Pivota delivery on your server.',
    data: '/reference/webhooks.json',
    label: 'Event catalog JSON',
  },
};

export function referenceMetadata(page: keyof typeof pages): Metadata {
  const { title, description, data } = pages[page];
  return {
    title: title + ' | Pivota developer reference',
    description,
    alternates: { canonical: PORTAL_ORIGIN + '/reference/' + page, types: { 'application/json': PORTAL_ORIGIN + data } },
  };
}

export function Reference({ page, sections, children }: {
  page: keyof typeof pages;
  sections: Record<string, string>;
  children: ReactNode;
}) {
  const { title, description, data, label } = pages[page];
  return (
    <div className="min-h-screen bg-white">
      <PublicHeader current={'/reference/' + page} />
      <div className="mx-auto grid max-w-6xl items-start gap-12 px-5 py-9 sm:px-10 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-16 lg:py-14">
        <nav aria-label="On this page" className="sticky top-10 hidden text-sm lg:block">
          <h2 className="mb-4 font-semibold">On this page</h2>
          <div className="space-y-3 border-l border-slate-200 pl-4 text-slate-600">
            {Object.entries(sections).map(([id, name]) => (
              <a key={id} href={'#' + id} className="block hover:text-[var(--portal-accent)] hover:underline">{name}</a>
            ))}
          </div>
        </nav>
        <article className="min-w-0 [overflow-wrap:anywhere] [&_pre]:whitespace-pre-wrap">
          <p className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--portal-accent)]">Public reference</p>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-4xl font-semibold tracking-tight sm:text-[2.65rem] sm:leading-tight">{title}</h1>
            <a href={data} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50">
              <FileJson2 aria-hidden size={16} />{label}
            </a>
          </div>
          <p className="mt-3 max-w-2xl text-lg leading-8 text-slate-600">{description}</p>
          <div className="[&_section]:mt-9 [&_section]:scroll-mt-5 [&_section]:space-y-4 [&_section]:border-t [&_section]:border-slate-200 [&_section]:pt-8 [&_h2]:text-2xl [&_h2]:font-semibold [&_h2]:tracking-tight [&_p]:leading-7 [&_p]:text-slate-700 [&_a]:font-medium [&_a]:text-[var(--portal-accent)] [&_a]:underline [&_a]:underline-offset-4 [&_p_code]:rounded [&_p_code]:bg-slate-100 [&_p_code]:px-1 [&_p_code]:text-sm">
            {children}
          </div>
        </article>
      </div>
    </div>
  );
}
