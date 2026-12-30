import CodePanel from '@/components/portal/CodePanel';
import Rich from '@/components/portal/RichText';
import SectionHeader from '@/components/portal/SectionHeader';
import SurfaceCard from '@/components/portal/SurfaceCard';
import {
  EMPTY_REASONS, OFFERS_ANSWER_FIELDS, OFFERS_EXAMPLE_CURL, OFFERS_INPUT_FIELDS, OFFERS_NOTES, OFFERS_SIGNAL_FIELDS, OFFERS_WHERE,
  PRODUCT_FIELDS, SEARCH_ANSWER_FIELDS, SEARCH_ANSWER_NOTES, SEARCH_ANSWER_WHERE,
} from '@/lib/search-answer';

const BOX = 'min-w-0 rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4 text-sm leading-6 text-[var(--portal-fg-muted)]';

export default function SearchAnswerGuide() {
  return (
    <div className="space-y-6">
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

      <SurfaceCard className="p-5">
        <SectionHeader title="Compare cross-store offers" description="What get_offers accepts and returns on the native MCP door, including barcode and product-URL lookups." />
        <div className="mt-5 text-sm leading-6 text-[var(--portal-fg-muted)]"><Rich text={OFFERS_WHERE} /></div>
        <div className="mt-4"><CodePanel code={OFFERS_EXAMPLE_CURL} language="curl" /></div>
        <div className="mt-6"><h3 className="text-sm font-semibold text-[var(--portal-fg)]">Inputs</h3></div>
        <dl className="mt-3 grid gap-3 xl:grid-cols-2">
          {OFFERS_INPUT_FIELDS.map((field) => (
            <div key={field.name} className={BOX}>
              <dt><Rich text={`\`${field.name}\``} /></dt>
              <dd className="mt-2"><Rich text={field.meaning} /></dd>
            </div>
          ))}
        </dl>
        <div className="mt-6"><h3 className="text-sm font-semibold text-[var(--portal-fg)]">Answer fields</h3></div>
        <dl className="mt-3 grid gap-3 xl:grid-cols-2">
          {OFFERS_ANSWER_FIELDS.map((field) => (
            <div key={field.name} className={BOX}>
              <dt><Rich text={`\`${field.name}\``} /></dt>
              <dd className="mt-2"><Rich text={field.meaning} /></dd>
            </div>
          ))}
        </dl>
        <div className="mt-4 text-sm leading-6 text-[var(--portal-fg-muted)]"><Rich text={OFFERS_SIGNAL_FIELDS} /></div>
        <dl className="mt-4 grid gap-3 xl:grid-cols-2">
          {OFFERS_NOTES.map((note) => (
            <div key={note.title} className={BOX}>
              <dt className="font-semibold text-[var(--portal-fg)]">{note.title}</dt>
              <dd className="mt-1"><Rich text={note.text} /></dd>
            </div>
          ))}
        </dl>
      </SurfaceCard>
    </div>
  );
}
