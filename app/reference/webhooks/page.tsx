import Link from 'next/link';
import CodePanel from '@/components/portal/CodePanel';
import { commissionGuide } from '@/lib/developer-journey';
import { verifyExample, webhookReference as spec } from '@/lib/public-webhooks';
import { Reference, referenceMetadata } from '../Reference';

export const metadata = referenceMetadata('webhooks');

function Definitions({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="divide-y divide-slate-200 text-sm leading-6">
      {rows.map(([name, description]) => (
        <div key={name} className="grid gap-1 py-3 sm:grid-cols-[15rem_1fr] sm:gap-4">
          <dt><code className="font-medium text-[var(--portal-accent)]">{name}</code></dt>
          <dd className="text-slate-700">{description}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function Webhooks() {
  return (
    <Reference page="webhooks" sections={{ status: 'How to follow an order', events: 'Event catalog', payload: 'Example deliveries', signature: 'Verify a delivery', retries: 'Retries and duplicates' }}>
      <section id="status">
        <h2>How should I follow an order?</h2>
        <p><strong>AgenPaz product URL.</strong> In both sandbox and production, poll MCP <code>get_order</code> with the <code>order_id</code> from <code>start_purchase</code>. Keep the same buyer and session. Wait <code>poll_after_seconds</code> between calls. Only <code>completed</code> confirms placement. Do not wait for a webhook. <Link href="/agents#product-link">See the purchase flow</Link>.</p>
        <p><strong>Hosted payment link.</strong> Use the <Link href="/reference/rest#order">REST order lookup</Link> for the order from <code>create_payment_link</code>. For UCP checkouts, poll <code>get_checkout</code>.</p>
        <p><strong>Subscribed events.</strong> For supported production integrations, Pivota sends a JSON POST to your HTTPS endpoint. Sign in to <Link href="/webhooks">configure subscriptions</Link> and test delivery. A payment or order event alone cannot confirm <a href={commissionGuide}>commission credit</a>.</p>
      </section>
      <section id="events">
        <h2>Event catalog</h2>
        <p>Check the events enabled for your account before relying on delivery. The <a href="/reference/webhooks.json">machine-readable catalog</a> includes the envelope and examples.</p>
        {Object.entries(spec.scope).map(([prefix, scope]) => (
          <div key={prefix}>
            <h3 className="rounded-lg bg-slate-50 px-3 py-2 text-sm font-medium leading-6">{scope}</h3>
            <Definitions rows={Object.entries(spec.events).filter(([name]) => name.startsWith(prefix + '.'))} />
          </div>
        ))}
      </section>
      <section id="payload">
        <h2>Example deliveries</h2>
        <p>These fictional examples show the event envelope. Use the verified <code>type</code> to interpret <code>data</code>. An endpoint test checks delivery without placing an order.</p>
        {spec.examples.map(example => <CodePanel key={example.type} language={example.type} code={JSON.stringify(example, null, 2)} />)}
      </section>
      <section id="signature">
        <h2>Verify a delivery</h2>
        <Definitions rows={Object.entries(spec.headers)} />
        <p>Keep the signing secret on your server. Pass the original request body as a Node.js Buffer and read the timestamp and signature from the headers. Reject failed verification before parsing JSON. Reformatting the body changes the signed bytes.</p>
        <CodePanel code={verifyExample} language="Node.js" />
      </section>
      <section id="retries">
        <h2>Retries and duplicates</h2>
        <p>Save the verified event with a unique constraint on its <code>id</code>. Acknowledge a stored event or a known duplicate with a 2xx response. Process each event once, even when Pivota delivers it more than once.</p>
        <p>Network failures, timeouts and HTTP 408, 429 or 5xx responses can trigger retries, up to {spec.delivery.maxAttempts} attempts in total. Retries can carry the original timestamp. Other 4xx responses stop automatic retries. Check the delivery history in the signed-in portal.</p>
      </section>
    </Reference>
  );
}
