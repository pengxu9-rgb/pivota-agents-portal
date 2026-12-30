import { NATIVE_MCP_RESOURCE, PUBLIC_MCP_RESOURCE, PUBLIC_READ_TOOLS, UCP_AUTH } from '@/lib/agent-doors';
import { API_CONFIG } from '@/lib/config';
import { activationGuide, commissionCoverage, commissionGuide, merchGuide, partnerContact, PORTAL_ORIGIN, purchaseGuide, referralDemo } from '@/lib/developer-journey';
import { GO_LIVE_ENABLED, SANDBOX_ENABLED } from '@/lib/features';
import { PRODUCT_LINK_CHECK, PURCHASE_MARKETS } from '@/lib/purchase-guide';
import { SANDBOX_MCP_RESOURCE, SANDBOX_EXAMPLES_URL } from '@/lib/sandbox-search';

// Public, static content for /agents and /agents.md. No account data or personalized links.
export const GUIDE_URL = PORTAL_ORIGIN + '/agents';
export const GUIDE_TITLE = 'Connect an AI shopping agent to Pivota';
export const GUIDE_REVIEWED = '2026-12-30';
export const GUIDE_TAGLINE = 'Making the web shoppable for AI agents.';
export const GUIDE_DESCRIPTION = 'Bring your own product URL to AgenPaz for buyer-approved checkout, compare offers with MerchPaz and learn which sales can earn your app a commission.';

export const PUBLIC_SEARCH = `curl -fsS --max-time 60 ${PUBLIC_MCP_RESOURCE} \\
  -H 'Content-Type: application/json' \\
  --data '{"jsonrpc":"2.0","id":2,"method":"tools/call",
    "params":{"name":"search_catalog",
      "arguments":{"query":"vitamin c serum","market":"US"}}}'`;

const link = (label: string, href: string) => ({ label, href });
const strong = (text: string) => ({ strong: text });
export type Line = (string | ReturnType<typeof link> | ReturnType<typeof strong>)[];
type Block = Line | { references: ReturnType<typeof link>[] } | { command: string } | { steps: Line[] } | { endpoints: { task: string; url: string; access: Line }[] };
type Section = { id: string; label: string; title: string; body: Block[] };

// Keep the answer before setup on /agents, /agents.md and /llms.txt.
export const introduction: Line[] = [
  [strong('Bring your own merchant product URL.'), ' AgenPaz checks the exact variant and price, even for items outside Pivota’s catalog. For eligible purchases, it hosts checkout for buyer approval and tracks the order to merchant confirmation.'],
  [strong('Already use Stripe?'), ' Keep your existing checkout. Pilot AgenPaz for products your app recommends from other merchants. Use MerchPaz to compare offers for the same variant across stores by price, stock and delivery time.'],
  [strong('Can my app earn without using MerchPaz search?'), ' Yes. Partners who bring their own product URLs to AgenPaz can qualify for commission in early access. MerchPaz discovery is optional. You don’t need a referral link for this route. ', commissionCoverage],
];

const references: Block[] = [
  ['Read the ', link('OpenAPI specification', PORTAL_ORIGIN + '/developers/openapi.json'), ' and these guides without signing in. Send `X-API-Key` for authorized REST merchant reads.'],
  { references: [
    link('REST API reference', PORTAL_ORIGIN + '/reference/rest'),
    link('Webhook reference', PORTAL_ORIGIN + '/reference/webhooks'),
    link('Webhook events (JSON)', PORTAL_ORIGIN + '/reference/webhooks.json'),
  ] },
  ['For a hosted payment link from `create_payment_link`, check its order ID over REST as shown in the ', link('hosted checkout example', 'https://pivota.cc/developers/verify'), '. Subscribe to signed events only for the integrations listed in the webhook reference. For AgenPaz orders from `start_purchase`, use MCP `get_order` in sandbox and production.'],
];

// Also rendered into /llms.txt. These decisions use the fictional offers from the
// public MerchPaz simulator, never a product ID, quote or eligibility promise.
const examples: Section[] = [
  {
    id: 'product-link', label: 'Use a product URL', title: 'How can my app turn a product URL into a buyer-approved order?',
    body: [
      ['Send the merchant’s product URL to `prepare_purchase` to check the item without placing an order. To try checkout without a charge, use a separate test key and a ', link('verified sandbox item', purchaseGuide), '.'],
      ['This ', link('product-link example', 'https://pivota.cc/developers/first-call#product-link'), ' shows a fictional shoe on the production MCP endpoint. Replace the sample domain, URL and variant with the buyer’s selection. On your server, send your production key in `X-Agent-API-Key` and a verified buyer token in `X-Agent-User-JWT`. Keep the same buyer and session (`sid`) throughout.'],
      { command: PRODUCT_LINK_CHECK },
      { steps: [
        ['The buyer wants one Retro Runner in Orange / Cream, US 9. Stop on a JSON-RPC `error` or `result.isError` even on HTTP 200. Read `result.content[0].text` as JSON and verify the variant and price in `selection`. If the item is ineligible, offer the store’s page before starting a purchase.'],
        ['Suppose `selection` confirms a unit price of USD 22.00 before shipping. Confirm the store, item, price and delivery address with the buyer. After consent, call `start_purchase` once with the same `variant_id` and `quantity`, `expected_unit_price_minor` of `2200` and `expected_currency` of `USD`. Use `selection.merchant_domain` and the returned `product_url` if present, otherwise the original URL. Include `consent_version`, `customer_email`, `shipping_address` and a new `idempotency_key`. Copy any returned `consent_version` unchanged. Otherwise use the version of the terms the buyer accepted. Omit `market_country` and `payment_preference`.'],
        ['Save the `order_id` even if `read_pending` is true and there is no link yet. Whenever `next_action.action_url` appears, give only the buyer the latest link unchanged. They may need to add a card before approval. Poll `get_order` even without a link. Wait `poll_after_seconds` between checks when provided and report success only on `completed`. While the order is open, never send the buyer to a second checkout. AgenPaz sends no purchase webhooks in either sandbox or production.'],
      ] },
    ],
  },
  {
    id: 'offers', label: 'Compare offers', title: 'How do I compare sellers for the same item?',
    body: [
      ['Use MerchPaz with an authorized sandbox or production key. Check `tools/list` for `get_offers`, then call `search_catalog` on that endpoint and ', link('compare offers', merchGuide + '#api'), ' with the returned `product_id` and market. When `tools/list` exposes `gtin` or `product_url` on `get_offers`, you can also compare stores directly from a GS1 barcode or a merchant product page URL with an explicit two-letter `market` (confirm any `price_is_informational` offer via `prepare_purchase` before quoting a checkout total). If the tool is missing, ', link('ask about access', 'https://pivota.cc/#contact'), ' without sharing your key.'],
      ['In the fictional Retro Runner example, both stores have Orange / Cream in US 9. Stride Supply offers USD 22 with delivery in four days. City Sport offers USD 26 in two days. The first saves USD 4 before shipping and tax. The second suits a buyer who needs the shoes in three days.'],
      ['Recheck the variant, stock and price with `get_product` for the chosen seller. If size 9 sells out at one store, only one offer matches. Use `get_alternatives` for a different shoe, such as the fictional Sprint Lite at USD 19.'],
      ['Merchants around the world use different ', link('store platforms', 'https://pivota.cc/merchants'), '. Stores on Shopify, WooCommerce, Wix and BigCommerce can connect directly. Ask Pivota about catalog setup for SHOPLINE, Shoplazza and Cafe24, and about individual DHgate or Shopee listings. Checkout depends on the store, item and buyer’s market. AgenPaz needs a merchant product page. Marketplace URLs are unsupported.'],
    ],
  },
  {
    id: 'commissions', label: 'Partner commissions', title: 'Can my app earn on its own product URL or a referral link?',
    body: [
      ['Yes. Both routes can qualify under Pivota’s early-access program. ', commissionCoverage, ' Use your own production key. It identifies your integration and does not guarantee credit. Keep credentials and buyer tokens out of attribution records.'],
      [strong('Your own product URL through AgenPaz.'), ' MerchPaz discovery is optional. Use the merchant’s direct product page and the exact variant. `prepare_purchase` checks purchase eligibility. Only `get_order` returning `completed` confirms placement. Check commission separately. MerchPaz manages program rules and attribution. A successful order alone does not establish commission credit.'],
      [strong('A Pivota referral to a store.'), ' Pass the returned `affiliate_url` to the buyer unchanged, including any tracking parameters. This route can qualify without AgenPaz checkout. A click alone earns nothing.'],
      [strong('An existing affiliate network.'), ' Third-party affiliate tracking does not carry through standard AgenPaz product-link checkout. Any Pivota commission is separate. If the buyer will use the original network link instead, choose that path before starting a purchase. Never open a second checkout for an unresolved order.'],
      ['Your agreement sets your share of net commission. Confirm the attribution window, payout timing and any minimum for each route. Terms for a referral link can differ from those for a direct AgenPaz purchase.'],
      ['Disclose any applicable commission beside the recommendation or link. Resolve overlapping claims with Pivota and count each qualifying sale once. Returns and cancellations can reverse credit. ', link('Review cost-per-sale eligibility', commissionGuide), ' or ', link('confirm your route', partnerContact), ' with a public sample URL, seller and market. Never send keys or buyer details.'],
      ['In the ', link('referral simulator', referralDemo), ', a qualifying sale at Stride Supply gets pending credit. A return reverses it. City Sport has no program in this example, but still wins on speed. Rank offers for the buyer. Sandbox orders earn no commission. Never follow a live referral link in a sandbox test.'],
    ],
  },
];

export const sections: Section[] = [
  ...examples,
  {
    id: 'rest-webhooks', label: 'REST and webhooks', title: 'Which orders support REST or webhooks?',
    body: references,
  },
  {
    id: 'search', label: 'Public search', title: 'What can I try without an account?',
    body: [
      ['Run this read-only Model Context Protocol (MCP) request to search the US catalog. It needs no key and cannot create an order.'],
      { command: PUBLIC_SEARCH },
      ['Check for a JSON-RPC `error` or `result.isError` even on HTTP 200. On success, read `result.structuredContent.products`. Look for `title` and `product_id` on a match. The array can be empty.'],
      ['The ', link('public server', 'https://pivota.cc/developers/verify'), ' offers ', PUBLIC_READ_TOOLS.map(name => '`' + name + '`').join(', '), '. Use `get_alternatives` to find different products.'],
    ],
  },
  {
    id: 'endpoints', label: 'MCP endpoints', title: 'Which endpoint should I use?',
    body: [
      { endpoints: [
        { task: 'Public research', url: PUBLIC_MCP_RESOURCE, access: ['No key. Read-only and rate-limited.'] },
        { task: 'Simulated checkout', url: SANDBOX_MCP_RESOURCE, access: SANDBOX_ENABLED
          ? ['Sign in to the ', link('sandbox', PORTAL_ORIGIN + '/sandbox'), ' for a separate test key.']
          : [link('Ask about sandbox access', 'https://pivota.cc/#contact'), ' for a separate test key.'] },
        { task: 'Live integration', url: NATIVE_MCP_RESOURCE, access: [link('Register your agent', PORTAL_ORIGIN + '/signup'), ' for a production key. Purchases need additional checks.'] },
      ] },
      ['Keep keys server-side. Send the matching key in `X-Agent-API-Key` to the sandbox or native production endpoint. On both, check for errors and parse the JSON in `result.content[0].text` for search. On sandbox tool calls, stop unless `result._meta.sandbox === true`.'],
    ],
  },
  {
    id: 'sandbox', label: 'Test checkout', title: 'How do I test checkout?',
    body: [
      ['Use only a verified sandbox item. The simulation creates no merchant order or charge.'],
      { steps: [
        ['Follow the ', link('sandbox walkthrough', purchaseGuide), ' to register a test buyer issuer. Use synthetic details. Purchase and order calls require your test key and a buyer token in `X-Agent-User-JWT`.'],
        ['Send `GET ' + SANDBOX_EXAMPLES_URL + '` with only the test key in `X-Agent-API-Key`. Require HTTP 200, `sandbox: true` and a current verified US/USD example. Stop if any check fails. Copy that example’s seller, product, variant, quantity, price and currency into the ', link('request templates', 'https://pivota.cc/developers/quickstart.json'), '.'],
        ['After explicit test consent, call `start_purchase` once with a new idempotency key. Save the `order_id`. Whenever `next_action.action_url` appears, give the latest link unchanged to the buyer alone. Only the buyer can approve.'],
        ['Poll `get_order` with the same buyer and order ID at `poll_after_seconds`. Only `completed` confirms the order. Stop on `failed`, `refused` or `expired`. If the outcome is uncertain, check the original order. Reuse the same idempotency key only for an identical retry.'],
      ] },
    ],
  },
  {
    id: 'live', label: 'Live orders', title: 'What changes for live orders?',
    body: [
      GO_LIVE_ENABLED
        ? ['Complete a simulated order, register your production buyer issuer and set up a production key. The account owner accepts the partner terms. Sign in to check ', link('go-live status', PORTAL_ORIGIN + '/go-live'), '.']
        : ['Live checkout is by invitation for approved agents and stores. ', link('Contact Pivota', 'https://pivota.cc/#contact'), ' to discuss access.'],
      [link('Live availability', activationGuide), ' depends on market, store and item.'],
      [PURCHASE_MARKETS],
    ],
  },
  {
    id: 'reference', label: 'API reference', title: 'Where can I find the complete API details?',
    body: [
      ['Read the ', link('full integration reference', PORTAL_ORIGIN + '/llms.txt'), ' for identity, error handling and order states. AgenPaz uses native MCP. Keep each checkout on one API and environment.'],
      ['For Universal Commerce Protocol, check the ', link('UCP profile', API_CONFIG.COMMERCE_MCP_BASE_URL + '/.well-known/ucp'), ' and ', link('merchant routes', 'https://pivota.cc/developers/first-call#protocol-merchants'), '. ', UCP_AUTH],
      ['Looking to ', link('connect your own store', 'https://merchant.pivota.cc/signup'), '? Review ', link('merchant onboarding', 'https://pivota.cc/merchant-onboarding'), ' first.'],
    ],
  },
];

function markdown(line: Line) {
  return line.map(part => {
    if (typeof part === 'string') return part;
    if ('strong' in part) return `**${part.strong}**`;
    return `[${part.label}](${part.href})`;
  }).join('');
}

export function buildGuideIntroduction() {
  return ['> ' + GUIDE_TAGLINE, ...introduction.map(markdown)].join('\n\n');
}

function renderBlock(block: Block): string {
  if (Array.isArray(block)) return markdown(block);
  if ('references' in block) return block.references.map(({ label, href }) => `- ${label} <${href}>`).join('\n');
  if ('command' in block) return ['```bash', block.command, '```'].join('\n');
  if ('steps' in block) return block.steps.map((line, i) => `${i + 1}. ${markdown(line)}`).join('\n');
  return [
    '| Task | MCP endpoint | Access |',
    '| --- | --- | --- |',
    ...block.endpoints.map(row => `| ${row.task} | \`${row.url}\` | ${markdown(row.access)} |`),
  ].join('\n');
}

function renderSection(section: Section) {
  return ['## ' + section.title, ...section.body.map(renderBlock)];
}

export function buildPublicReferences() {
  return references.map(renderBlock).join('\n\n');
}

export function buildIntegrationExamples() {
  return examples.flatMap(renderSection).join('\n\n');
}

export function buildAgentGuide() {
  return [
    '# ' + GUIDE_TITLE, buildGuideIntroduction(),
    ...sections.flatMap(renderSection),
    'Last reviewed ' + GUIDE_REVIEWED,
  ].join('\n\n') + '\n';
}
