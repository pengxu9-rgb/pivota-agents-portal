import Link from 'next/link';
import CodePanel from '@/components/portal/CodePanel';
import { commissionGuide } from '@/lib/developer-journey';
import { Reference, referenceMetadata } from '../Reference';
import OperationIndex from './OperationIndex';

export const metadata = referenceMetadata('rest');

const merchantRead = `curl -fsS 'https://api.pivota.cc/agent/v1/merchants?scope=available&limit=10' \\
  -H "X-API-Key: $PIVOTA_API_KEY"`;
const orderRead = `curl -fsS "https://api.pivota.cc/agent/v2/orders/$ORDER_ID" \\
  -H "Authorization: Bearer $PIVOTA_API_KEY"`;

export default function Rest() {
  return (
    <Reference page="rest" sections={{ route: 'Choose a flow', merchants: 'Find merchants', order: 'Check a hosted order', errors: 'Handle errors', operations: 'Browse operations' }}>
      <section id="route">
        <h2>Already have a product URL?</h2>
        <p>Start with the <Link href="/agents#product-link">AgenPaz product link example</Link>. Use MCP <code>prepare_purchase</code> to check the variant. After buyer consent, call <code>start_purchase</code> once. Follow that same order with <code>get_order</code> in sandbox and production. Only <code>completed</code> confirms placement.</p>
        <p>Use REST for authorized merchant data and supported order flows. Keep each checkout on the interface where it started. An order from a hosted payment link has a <a href="#order">separate REST lookup</a>.</p>
        <p>The documentation is public. Requests below require an authorized production key on your server. Keep it out of client code, shared prompts and logs. The examples use <code>https://api.pivota.cc</code> and only read data.</p>
      </section>
      <section id="merchants">
        <h2>Find merchants for your integration</h2>
        <p>Use <code>GET /agent/v1/merchants</code> with <code>scope=available</code> for merchants your key can access through REST. Send the key in <code>X-API-Key</code>.</p>
        <CodePanel code={merchantRead} language="cURL" />
        <p>Read <code>merchant_id</code> in each item of <code>merchants</code>. Page through the results with <code>limit</code> (1–100) and <code>offset</code> (starting at 0). Choose <code>scope=mine</code> for merchants in your order history.</p>
        <p>For a <a href="https://pivota.cc/developers/first-call#protocol-merchants">protocol merchant</a>, use <code>scope=protocol</code> and a market such as <code>market=US</code>. Results identify a domain, market and checkout routes. A domain cannot replace a REST merchant ID. Check the exact item and route before offering to buy.</p>
      </section>
      <section id="order">
        <h2>Check a hosted payment link order</h2>
        <p>For the <a href="https://pivota.cc/developers/verify">hosted checkout example</a>, set <code>ORDER_ID</code> to the ID returned by <code>create_payment_link</code>. Use <code>GET /agent/v2/orders/{'{order_id}'}</code> with the authorized Bearer key.</p>
        <CodePanel code={orderRead} language="cURL" />
        <p>In this fictional response excerpt, the lookup succeeded but the buyer has yet to pay.</p>
        <CodePanel language="JSON" code={JSON.stringify({status: 'success', order: { order_id: 'ord_example', state: 'awaiting_checkout', payment_status: 'pending' }}, null, 2)} />
        <p>Read <code>order.state</code> and <code>order.payment_status</code>. Payment can succeed while the merchant is still confirming the order. Check <Link href="/reference/webhooks">event availability</Link> and <a href={commissionGuide}>commission eligibility</a> separately.</p>
      </section>
      <section id="errors">
        <h2>Handle errors</h2>
        <p>On 401, verify the production key and header. On 403, check the account’s permissions for the resource. On 404, confirm the order ID and the checkout route. On 422, review the request fields. Respect rate limits on 429. A failed lookup never justifies starting a second checkout.</p>
      </section>
      <section id="operations">
        <h2>Browse REST operations</h2>
        <p>This read-only index uses the <a href="/developers/openapi.json">public OpenAPI definition</a>. Some operations require separate access. A listed route does not authorize an integration or replace the AgenPaz MCP flow.</p>
        <OperationIndex />
      </section>
    </Reference>
  );
}
