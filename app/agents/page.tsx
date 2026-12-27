import type { Metadata } from 'next';
import Link from 'next/link';
import { FileText } from 'lucide-react';
import CodePanel from '@/components/portal/CodePanel';
import RichText from '@/components/portal/RichText';
import { GUIDE_DESCRIPTION, GUIDE_REVIEWED, GUIDE_TAGLINE, GUIDE_TITLE, GUIDE_URL, introduction, sections, type Line } from '@/lib/agent-guide';
import CopyGuideUrl from './CopyGuideUrl';

const markdownUrl = GUIDE_URL + '.md';

export const metadata: Metadata = {
  title: GUIDE_TITLE + ' | Developer guide',
  description: GUIDE_DESCRIPTION,
  alternates: { canonical: GUIDE_URL, types: { 'text/markdown': markdownUrl } },
};

function Text({ line }: { line: Line }) {
  return line.map((part, i) => {
    if (typeof part === 'string') return <RichText key={i} text={part} />;
    if ('strong' in part) return <strong key={i} className="font-semibold text-slate-900">{part.strong}</strong>;
    return <a key={i} href={part.href} className="font-medium text-[var(--portal-accent)] underline decoration-indigo-200 underline-offset-4 hover:decoration-current">{part.label}</a>;
  });
}

export default function AgentGuide() {
  return (
    <div className="min-h-screen bg-white">
      <header className="border-b">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-10">
          <a href="https://pivota.cc/" className="flex items-center gap-2">
            <span aria-hidden className="pv-logo pv-logo--gradient pv-logo--md" />
            <span className="pv-wordmark pv-wordmark--sm">Pivota</span>
            <span className="ml-2 hidden border-l pl-4 text-sm text-slate-600 sm:inline">Developers</span>
          </a>
          <div className="flex items-center gap-4 text-sm font-medium">
            <Link href="/login" className="hover:underline">Sign in</Link>
            <Link href="/signup" className="rounded-lg border border-[var(--portal-border-strong)] px-3 py-2 hover:bg-slate-50">Register agent</Link>
          </div>
        </div>
      </header>
      <div className="mx-auto grid max-w-6xl items-start gap-10 px-5 py-10 sm:px-10 lg:grid-cols-[13rem_1fr] lg:gap-16 lg:py-16">
        <nav aria-label="Guide sections" className="sticky top-10 hidden text-sm lg:block">
          <h2 className="mb-4 font-semibold">On this page</h2>
          <ul className="space-y-3 border-l pl-4 text-slate-600">
            {sections.map(section => (
              <li key={section.id}><a href={'#' + section.id} className="hover:text-[var(--portal-accent)] hover:underline">{section.label}</a></li>
            ))}
          </ul>
        </nav>
        <article className="min-w-0 [overflow-wrap:anywhere] [&_pre]:whitespace-pre-wrap">
          <p className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--portal-accent)]">Developer quickstart</p>
          <h1 className="text-balance text-3xl font-semibold tracking-tight sm:text-[2.65rem] sm:leading-[1.12]">{GUIDE_TITLE}</h1>
          <p className="mt-4 text-lg leading-8 text-slate-600">{GUIDE_TAGLINE}</p>
          <div className="mt-5 space-y-3 leading-7 text-slate-700">
            {introduction.map((line, i) => <p key={i}><Text line={line} /></p>)}
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <CopyGuideUrl url={markdownUrl} />
            <a href="/agents.md" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--portal-border-strong)] px-3 text-sm font-medium hover:bg-slate-50">
              <FileText aria-hidden size={16} /> Read as Markdown
            </a>
          </div>
          {sections.map(section => (
            <section key={section.id} id={section.id}
              className="mt-9 scroll-mt-6 space-y-4 border-t pt-8 leading-7 text-slate-700 [&_p_code]:bg-slate-100 [&_li_code]:bg-slate-100">
              <h2 className="text-2xl font-semibold tracking-tight text-slate-900">{section.title}</h2>
              {section.body.map((block, i) => {
                if (Array.isArray(block)) return <p key={i}><Text line={block} /></p>;
                if ('command' in block) return <CodePanel key={i} code={block.command} language="bash" />;
                if ('steps' in block) return (
                  <ol key={i} className="list-decimal space-y-4 pl-6 marker:font-semibold marker:text-[var(--portal-accent)]">
                    {block.steps.map((step, j) => <li key={j} className="pl-1"><Text line={step} /></li>)}
                  </ol>
                );
                return (
                  <dl key={i} className="divide-y rounded-xl border bg-slate-50 text-sm leading-6">
                    {block.endpoints.map(row => (
                      <div key={row.url} className="grid gap-1 p-4 sm:grid-cols-2 sm:items-center sm:gap-4">
                        <dt><strong className="block font-semibold text-slate-900">{row.task}</strong><code>{row.url}</code></dt>
                        <dd><Text line={row.access} /></dd>
                      </div>
                    ))}
                  </dl>
                );
              })}
            </section>
          ))}
          <footer className="mt-10 border-t pt-5 text-sm text-slate-600">Last reviewed <time dateTime={GUIDE_REVIEWED}>{GUIDE_REVIEWED}</time></footer>
        </article>
      </div>
    </div>
  );
}
