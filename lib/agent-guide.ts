import { NATIVE_MCP_RESOURCE, PUBLIC_MCP_RESOURCE, PUBLIC_READ_TOOLS, UCP_AUTH } from '@/lib/agent-doors';
import { API_CONFIG } from '@/lib/config';
import { activationGuide, merchGuide, PORTAL_ORIGIN, purchaseGuide } from '@/lib/developer-journey';
import { GO_LIVE_ENABLED, SANDBOX_ENABLED } from '@/lib/features';
import { PURCHASE_MARKETS } from '@/lib/purchase-guide';
import { SANDBOX_MCP_RESOURCE, SANDBOX_EXAMPLES_URL } from '@/lib/sandbox-search';

// Public, static content for /agents and /agents.md. No account data or personalized links.
export const GUIDE_URL = PORTAL_ORIGIN + '/agents';
export const GUIDE_TITLE = 'Connect an AI shopping agent to Pivota';
export const GUIDE_REVIEWED = '2026-12-26';
export const GUIDE_INTRO = 'Search products and compare offers with MerchPaz. Already have a product link? Skip search and use AgenPaz for buyer-approved checkout on eligible items.';

export const PUBLIC_SEARCH = `curl -fsS --max-time 60 ${PUBLIC_MCP_RESOURCE} \\
  -H 'Content-Type: application/json' \\
  --data '{"jsonrpc":"2.0","id":2,"method":"tools/call",
    "params":{"name":"search_catalog",
      "arguments":{"query":"vitamin c serum","market":"US"}}}'`;

const link = (label: string, href: string) => ({ label, href });
export type Line = (string | ReturnType<typeof link>)[];
type Block = Line | { command: string } | { steps: Line[] } | { endpoints: { task: string; url: string; access: Line }[] };
type Section = { id: string; label: string; title: string; body: Block[] };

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
  {
    id: 'offers', label: 'Compare offers', title: 'How do I compare sellers for the same item?',
    body: [
      ['Call `tools/list` with your sandbox or production key. If `get_offers` appears, search on that endpoint and ', link('compare offers', merchGuide + '#api'), ' using the returned `product_id` and market. Match the exact variant. If the tool is missing, ', link('ask Pivota about access', 'https://pivota.cc/#contact'), ' with the endpoint and use case. Keep your key private.'],
    ],
  },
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
      ['For a ', link('store product link', 'https://pivota.cc/developers/first-call#product-link'), ', call `prepare_purchase` with verified buyer identity to check eligibility and the selected variant. ', link('Live availability', activationGuide), ' depends on market, store and item.'],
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
  return line.map(part => typeof part === 'string' ? part : `[${part.label}](${part.href})`).join('');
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

export function buildAgentGuide() {
  return [
    '# ' + GUIDE_TITLE, '> ' + GUIDE_INTRO,
    ...sections.flatMap(section => ['## ' + section.title, ...section.body.map(renderBlock)]),
    'Last reviewed ' + GUIDE_REVIEWED,
  ].join('\n\n') + '\n';
}
