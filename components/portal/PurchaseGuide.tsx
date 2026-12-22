import type { ReactNode } from 'react';
import CodePanel from '@/components/portal/CodePanel';
import RichText from '@/components/portal/RichText';
import SectionHeader from '@/components/portal/SectionHeader';
import SurfaceCard from '@/components/portal/SurfaceCard';
import {
  CATALOG_PURCHASE, ERROR_SHAPE, FIELD_FORMATS, GO_LIVE_STEPS, OPEN_LINK_RULES, ORDER_NOTES, ORDER_STATES, PRODUCT_URL_RULES, PURCHASE_ERRORS,
  PURCHASE_EXAMPLES, PURCHASE_INTRO, PURCHASE_STEPS, REFUSAL_CAUSES, SANDBOX_PURCHASE, TOKEN_EXAMPLE, TOKEN_RULES,
} from '@/lib/purchase-guide';

const BODY = 'text-sm leading-6 text-[var(--portal-fg-muted)]';
const BOX = `min-w-0 rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4 ${BODY}`;

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <SurfaceCard className="min-w-0 p-5">
      <SectionHeader title={title} description={description} />
      <div className="mt-5 space-y-4">{children}</div>
    </SurfaceCard>
  );
}

function List({ items, ordered = false }: { items: string[]; ordered?: boolean }) {
  const Tag = ordered ? 'ol' : 'ul';
  return (
    <Tag className={`${ordered ? 'list-decimal' : 'list-disc'} space-y-2 pl-5 ${BODY}`}>
      {items.map((item) => <li key={item}><RichText text={item} /></li>)}
    </Tag>
  );
}

function Terms({ rows }: { rows: { name: string; meaning: string }[] }) {
  return (
    <dl className="grid gap-3 xl:grid-cols-2">
      {rows.map((row) => (
        <div key={row.name} className={BOX}>
          <dt><RichText text={`\`${row.name}\``} /></dt>
          <dd className="mt-2"><RichText text={row.meaning} /></dd>
        </div>
      ))}
    </dl>
  );
}

export default function PurchaseGuide() {
  return (
    <div className="space-y-6">
      <Section title="Buy with AgenPaz" description="Everything your agent needs to buy a product for a signed-in buyer.">
        <p className={BODY}><RichText text={PURCHASE_INTRO} /></p>
        <ol className="space-y-3">
          {PURCHASE_STEPS.map((step, index) => (
            <li key={step.title} className={BOX}>
              <p className="font-semibold text-[var(--portal-fg)]">{index + 1}. <RichText text={step.title} /></p>
              <p className="mt-2"><RichText text={step.text} /></p>
            </li>
          ))}
        </ol>
        <p className={BODY}><RichText text={CATALOG_PURCHASE} /></p>
      </Section>

      <Section title="Opening buyer pages" description="In a mobile app, an in-app browser tab is best. Never an iframe or an embedded WebView."><List items={OPEN_LINK_RULES} /></Section>

      <Section title="Examples" description="Placeholder values. For the sandbox, use its endpoint and your ak_test_ key.">
        <CodePanel code={PURCHASE_EXAMPLES.prepare} language="curl" />
        <CodePanel code={PURCHASE_EXAMPLES.start} language="curl" />
        <CodePanel code={PURCHASE_EXAMPLES.getOrder} language="curl" />
        <p className={BODY}>A get_order answer, parsed from <RichText text="`result.content[0].text`" />:</p>
        <CodePanel code={PURCHASE_EXAMPLES.orderAnswer} language="json" />
      </Section>

      <Section title="Field formats"><Terms rows={FIELD_FORMATS} /></Section>

      <Section title="Markets and product URLs"><List items={PRODUCT_URL_RULES} /></Section>

      <Section title="Buyer token">
        <List items={TOKEN_RULES} />
        <CodePanel code={TOKEN_EXAMPLE} language="json" />
      </Section>

      <Section title="Order states" description="The status get_order reports.">
        <Terms rows={ORDER_STATES} />
        <List items={ORDER_NOTES} />
      </Section>

      <Section title="Errors and retries">
        <p className={BODY}><RichText text={ERROR_SHAPE} /></p>
        <dl className="grid gap-3 xl:grid-cols-2">
          {PURCHASE_ERRORS.map((row) => (
            <div key={row.answer + row.situation} className={BOX}>
              <dt className="font-semibold text-[var(--portal-fg)]"><RichText text={row.situation} /></dt>
              <dd className="mt-2"><RichText text={row.answer} /></dd>
              <dd className="mt-2"><RichText text={row.action} /></dd>
            </div>
          ))}
        </dl>
        <p className={BODY}><RichText text={REFUSAL_CAUSES} /></p>
      </Section>

      <Section title="Buy in the sandbox"><List items={SANDBOX_PURCHASE} /></Section>

      <Section title="Go live"><List items={GO_LIVE_STEPS} ordered /></Section>
    </div>
  );
}
