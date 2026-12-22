import { Fragment } from 'react';
import SectionHeader from '@/components/portal/SectionHeader';
import SurfaceCard from '@/components/portal/SurfaceCard';
import { EMPTY_REASONS, PRODUCT_FIELDS, SEARCH_ANSWER_FIELDS, SEARCH_ANSWER_NOTES, SEARCH_ANSWER_WHERE } from '@/lib/search-answer';

const CODE = '[overflow-wrap:anywhere] rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]';
const BOX = 'min-w-0 rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4 text-sm leading-6 text-[var(--portal-fg-muted)]';

/** Text with `code` spans. */
function Rich({ text }: { text: string }) {
  return <>{text.split('`').map((part, i) => (i % 2 ? <code key={i} className={CODE}>{part}</code> : <Fragment key={i}>{part}</Fragment>))}</>;
}

export default function SearchAnswerGuide() {
  return (
    <SurfaceCard className="p-5">
      <SectionHeader title="Read the search answer" description="What search_catalog returns on the native MCP door, and what to do when it is empty." />
      <div className="mt-5 text-sm leading-6 text-[var(--portal-fg-muted)]"><Rich text={SEARCH_ANSWER_WHERE} /></div>
      <dl className="mt-4 grid gap-3 xl:grid-cols-2">
        {SEARCH_ANSWER_FIELDS.map((field) => (
          <div key={field.name} className={BOX}>
            <dt><Rich text={`\`${field.name}\``} /></dt>
            <dd className="mt-2"><Rich text={field.meaning} /></dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 text-sm leading-6 text-[var(--portal-fg-muted)]"><Rich text={PRODUCT_FIELDS} /></div>
      <div className="mt-6"><h3 className="text-sm font-semibold text-[var(--portal-fg)]">When no products come back</h3></div>
      <dl className="mt-3 grid gap-3 xl:grid-cols-3">
        {EMPTY_REASONS.map((row) => (
          <div key={row.name} className={BOX}>
            <dt><Rich text={`\`${row.name}\``} /></dt>
            <dd className="mt-2">{row.meaning} <span className="font-medium text-[var(--portal-fg)]">{row.action}</span></dd>
          </div>
        ))}
      </dl>
      <dl className="mt-3 grid gap-3 xl:grid-cols-2">
        {SEARCH_ANSWER_NOTES.map((note) => (
          <div key={note.title} className={BOX}>
            <dt className="font-semibold text-[var(--portal-fg)]">{note.title}</dt>
            <dd className="mt-1"><Rich text={note.text} /></dd>
          </div>
        ))}
      </dl>
    </SurfaceCard>
  );
}
