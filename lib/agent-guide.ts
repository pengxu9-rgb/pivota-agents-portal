import { NATIVE_MCP_RESOURCE, PUBLIC_MCP_RESOURCE, PUBLIC_READ_TOOLS, UCP_AUTH } from '@/lib/agent-doors';
import { API_CONFIG } from '@/lib/config';
import { activationGuide, commissionCoverage, commissionGuide, merchGuide, partnerContact, PORTAL_ORIGIN, purchaseGuide, referralDemo } from '@/lib/developer-journey';
import { GO_LIVE_ENABLED, SANDBOX_ENABLED } from '@/lib/features';
import { PURCHASE_MARKETS } from '@/lib/purchase-guide';
import { SANDBOX_MCP_RESOURCE, SANDBOX_EXAMPLES_URL } from '@/lib/sandbox-search';

// Public, static content for /agents and /agents.md. No account data or personalized links.
export const GUIDE_URL = PORTAL_ORIGIN + '/agents';
export const GUIDE_TITLE = 'Connect an AI shopping agent to Pivota';
export const GUIDE_REVIEWED = '2026-12-27';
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
type Block = Line | { command: string } | { steps: Line[] } | { endpoints: { task: string; url: string; access: Line }[] };
type Section = { id: string; label: string; title: string; body: Block[] };

// Keep the answer before setup on /agents, /agents.md and /llms.txt.
export const introduction: Line[] = [
  [strong('Bring your own merchant product URL.'), ' Use AgenPaz to check the exact variant, get buyer approval and track the order to merchant confirmation. The item can be outside Pivota’s catalog. Use MerchPaz to compare sellers if you need help choosing an offer.'],
  [strong('Can my app earn without using MerchPaz search?'), ' Yes. Partners who bring their own product URLs to AgenPaz can qualify for commission in early access. MerchPaz discovery is optional. ', commissionCoverage],
  ['MerchPaz manages program rules and attribution. AgenPaz handles eligible checkout and order status. A successful order alone does not establish commission credit. Third-party affiliate tracking does not carry through standard AgenPaz product-link checkout.'],
];

// Also rendered into /llms.txt. These decisions use the fictional offers from the
// public MerchPaz simulator, never a product ID, quote or eligibility promise.
const examples: Section[] = [
  {
    id: 'product-link', label: 'Use a product URL', title: 'How can my app turn a product URL into a buyer-approved order?',
    body: [
      ['Keep your catalog and skip search. For eligible live orders, call AgenPaz on native MCP with your production key and a verified buyer token in `X-Agent-User-JWT`. Here’s a ', link('product-link example', 'https://pivota.cc/developers/first-call#product-link'), ' with a fictional shoe.'],
      { steps: [
        ['The buyer wants one Retro Runner in Orange / Cream, US 9. For `https://stride.example/products/retro-runner?variant=901`, call `prepare_purchase` with that URL, `merchant_domain` of `stride.example`, `variant_id` of `"901"`, quantity 1 and `market_country` of `US`. Verify the returned variant and price. If the item is ineligible, offer the store’s page before starting a purchase.'],
        ['Suppose `selection` confirms USD 22.00. Confirm the item, price and delivery address with the buyer. After consent, call `start_purchase` with the same `variant_id` and `quantity`, `expected_unit_price_minor` of `2200` and `expected_currency` of `USD`. Use `selection.merchant_domain` and the returned `product_url` if present, otherwise the original URL. Include `consent_version`, `customer_email`, `shipping_address` and a new `idempotency_key`. Omit `market_country` and `payment_preference`.'],
        ['Save the `order_id`. Give only the buyer the latest private approval link unchanged. Poll `get_order` and report success only on `completed`. While the order is open, never send the buyer to a second checkout.'],
      ] },
    ],
  },
  {
    id: 'offers', label: 'Compare offers', title: 'How do I compare sellers for the same item?',
    body: [
      ['Use an authorized sandbox or production key. Check `tools/list` for `get_offers`, then search on that endpoint and ', link('compare offers', merchGuide + '#api'), ' with the returned `product_id` and market. If the tool is missing, ', link('ask about access', 'https://pivota.cc/#contact'), ' without sharing your key.'],
      ['In the fictional Retro Runner example, both stores have Orange / Cream in US 9. Stride Supply offers USD 22 with delivery in four days. City Sport offers USD 26 in two days. The first saves USD 4 before shipping and tax. The second suits a buyer who needs the shoes in three days.'],
      ['Recheck the variant, stock and price with `get_product` for the chosen seller. If size 9 sells out at one store, only one offer matches. Use `get_alternatives` for a different shoe, such as the fictional Sprint Lite at USD 19.'],
    ],
  },
  {
    id: 'commissions', label: 'Partner commissions', title: 'Can a shopping assistant earn a referral commission?',
    body: [
      ['Yes. Both routes can qualify under Pivota’s early-access program. ', commissionCoverage, ' Use your own production key. It identifies your integration and does not guarantee credit. Keep credentials and buyer tokens out of attribution records.'],
      [strong('Your own product URL through AgenPaz.'), ' MerchPaz discovery is optional. Use the merchant’s direct product page and the exact variant. `prepare_purchase` checks purchase eligibility. After consent, start one purchase, give the buyer the private approval link unchanged and follow the same order. Only `get_order` returning `completed` confirms placement. Check commission separately under your agreement.'],
      [strong('A Pivota referral to a store.'), ' Pass the returned `affiliate_url` to the buyer unchanged, including any tracking parameters. This route can qualify without AgenPaz checkout. A click alone earns nothing.'],
      [strong('An existing affiliate network.'), ' Standard AgenPaz checkout does not pass that network’s tracking to the store. Any Pivota commission is separate. If the buyer will use the original network link instead, choose that path before starting a purchase. Never open a second checkout for an unresolved order.'],
      ['Disclose any applicable commission beside the recommendation or link. Resolve overlapping claims with Pivota and count each qualifying sale once. Returns and cancellations can reverse credit. ', link('Review cost-per-sale eligibility', commissionGuide), ' or ', link('confirm your route', partnerContact), ' with a public sample URL, seller and market. Never send keys or buyer details.'],
      ['In the ', link('referral simulator', referralDemo), ', a qualifying sale at Stride Supply gets pending credit. A return reverses it. City Sport has no program in this example, but still wins on speed. Rank offers for the buyer. Sandbox orders earn no commission. Never follow a live referral link in a sandbox test.'],
    ],
  },
];

export const sections: Section[] = [
  {
    id: 'search', label: 'First search', title: 'What can I try without an account?',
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
  ...examples,
  {
    id: 'sandbox', label: 'Test checkout', title: 'How do I test checkout?',
    body: [
      ['Use only a verified sandbox item. The simulation creates no merchant order or charge.'],
      { steps: [
        ['Follow the ', link('sandbox walkthrough', purchaseGuide), ' to register a test buyer issuer. Use synthetic details. Purchase and order calls require your test key and a buyer token in `X-Agent-User-JWT`.'],
        ['Send `GET ' + SANDBOX_EXAMPLES_URL + '` with only the test key in `X-Agent-API-Key`. Require HTTP 200, `sandbox: true` and a current verified US/USD example. Stop if any check fails. Copy that example’s seller, product, variant, quantity, price and currency into the ', link('request templates', 'https://pivota.cc/developers/quickstart.json'), '.'],
        ['After explicit test consent, call `start_purchase` once with a new idempotency key. Save the `order_id`. Give the buyer the latest private `next_action.action_url` unchanged. Only the buyer can approve.'],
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
      ['The separate ', link('REST API', PORTAL_ORIGIN + '/developers/openapi.json'), ' uses `X-API-Key` for authorized merchant reads.'],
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
