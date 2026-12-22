'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BookOpen, Braces, Cable, ExternalLink, FileCode2, FlaskConical, Globe2, KeyRound, Package, RefreshCw, ShoppingBag, Webhook } from 'lucide-react';
import CodePanel from '@/components/portal/CodePanel';
import ConsoleTabs from '@/components/portal/ConsoleTabs';
import EmptyState from '@/components/portal/EmptyState';
import InlineNotice from '@/components/portal/InlineNotice';
import MetricCard from '@/components/portal/MetricCard';
import PageHeader from '@/components/portal/PageHeader';
import PurchaseGuide from '@/components/portal/PurchaseGuide';
import SearchAnswerGuide from '@/components/portal/SearchAnswerGuide';
import SectionHeader from '@/components/portal/SectionHeader';
import StatusBadge from '@/components/portal/StatusBadge';
import SurfaceCard from '@/components/portal/SurfaceCard';
import { agentApi } from '@/lib/api-client';
import { API_CONFIG } from '@/lib/config';
import { GO_LIVE_ENABLED, SANDBOX_BROWSER_SEARCH, SANDBOX_ENABLED } from '@/lib/features';
import { SANDBOX_SEARCH_CURL } from '@/lib/sandbox-search';
import { activationRequest, offlinePreview, previewDescription, purchaseGuide, merchGuide, starter, referralDemo } from '@/lib/developer-journey';
import { developerStandards } from '@/lib/developer-standards';
import { DOOR_EXAMPLES, FIRST_CALL, OAUTH_METADATA_URL, UCP_RESOURCE, agentDoors } from '@/lib/agent-doors';
import { logError } from '@/lib/safe-log';

const API_BASE = API_CONFIG.AGENT_API_V1_BASE_URL;

const REST_EXAMPLES = {
  auth: `curl ${API_BASE}/merchants \\\n  -H "X-API-Key: YOUR_API_KEY"`,
  quotePreview: `curl -X POST "${API_BASE}/quotes/preview" \\\n  -H "Content-Type: application/json" \\\n  -H "X-API-Key: YOUR_API_KEY" \\\n  -d '{\n    "merchant_id": "merch_...",\n    "items": [{ "product_id": "prod_...", "variant_id": "var_...", "quantity": 1 }]\n  }'`,
  orderCreate: `curl -X POST "${API_BASE}/orders/create" \\\n  -H "Content-Type: application/json" \\\n  -H "X-API-Key: YOUR_API_KEY" \\\n  -d '{\n    "quote_id": "q_...",\n    "merchant_id": "merch_...",\n    "customer_email": "buyer@example.com",\n    "items": [\n      {\n        "product_id": "prod_...",\n        "variant_id": "var_...",\n        "quantity": 1,\n        "unit_price": "19.99",\n        "subtotal": "19.99"\n      }\n    ],\n    "shipping_address": {\n      "name": "Alex Doe",\n      "address_line1": "123 Main St",\n      "city": "San Francisco",\n      "state": "CA",\n      "postal_code": "94105",\n      "country": "US"\n    }\n  }'`,
  webhookVerification: `import crypto from 'crypto';\n\nexport function verifyPivotaSignature({ rawBody, timestamp, signature, secret }) {\n  const payload = \`${'${timestamp}.${rawBody}'}\`;\n  const digest = crypto\n    .createHmac('sha256', secret)\n    .update(payload, 'utf8')\n    .digest('hex');\n\n  return signature === \`v1=\${digest}\`;\n}`,
};

/**
 * Partner sandbox: a separate deployment with a copy of the catalog, where purchases are simulated
 * through our payment partner's sandbox. Every fact on the Sandbox tab was checked against the live
 * sandbox. Do not name the payment partner on this page, and keep test card numbers out of this
 * public repo. Link to the signed-in sandbox for the official test card reference.
 */
const SANDBOX_MCP_URL = 'https://sandbox.mcp.pivota.cc/mcp';
const SANDBOX_BUYER_PAGES = 'https://sandbox.agenpaz.com';
const PRODUCTION_MCP_URL = 'https://commerce.mcp.pivota.cc/mcp';

const SANDBOX_EXAMPLES = {
  python: `import json, os, re
from http.client import HTTPSConnection

key = os.environ["SANDBOX_AGENT_KEY"]
if not re.fullmatch(r"ak_test_[0-9a-f]{64}", key):
    raise ValueError("Use a sandbox key")
request = {
    "jsonrpc": "2.0", "id": 1, "method": "tools/call",
    "params": {"name": "search_catalog",
               "arguments": {"query": "niacinamide serum", "market": "US"}}
}
client = HTTPSConnection("sandbox.mcp.pivota.cc", timeout=45)
try:
    client.request("POST", "/mcp", json.dumps(request),
                   {"Content-Type": "application/json", "X-Agent-API-Key": key})
    response = client.getresponse()
    if response.status != 200:
        raise RuntimeError(f"HTTP {response.status}")
    rpc = json.load(response)
finally:
    client.close()

result = rpc.get("result") or {}
if rpc.get("error") or result.get("isError") or result.get("_meta", {}).get("sandbox") is not True:
    raise RuntimeError("Could not verify a sandbox result")
payload = json.loads(result["content"][0]["text"])
print(len(payload["products"]), "products")`,
  toolsList: `curl -sS ${SANDBOX_MCP_URL} \\
  -H "Content-Type: application/json" \\
  -H "X-Agent-API-Key: $SANDBOX_AGENT_KEY" \\
  --data '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`,
  startPurchase: `curl -sS ${SANDBOX_MCP_URL} \\
  -H "Content-Type: application/json" \\
  -H "X-Agent-API-Key: $SANDBOX_AGENT_KEY" \\
  -H "X-Agent-User-JWT: $PIVOTA_BUYER_JWT" \\
  --data '{"jsonrpc":"2.0","id":3,"method":"tools/call",
    "params":{"name":"start_purchase","arguments":{
      "idempotency_key":"YOUR_UNIQUE_KEY",
      "merchant_id":"SELLER_ID_THAT_GET_PRODUCT_ACCEPTS",
      "product_id":"PRODUCT_ID",
      "variant_id":"VARIANT_ID",
      "quantity":1,
      "expected_unit_price_minor":1999,
      "expected_currency":"USD",
      "consent_version":"terms-v1",
      "customer_email":"buyer@example.com",
      "shipping_address":{
        "name":"Alex Doe",
        "phone":"+14155550123",
        "address_line1":"123 Main St",
        "city":"San Francisco",
        "state":"CA",
        "postal_code":"94105",
        "country":"US"}}}}'`,
};

const SANDBOX_ORDER_STATES = ['routing', 'needs_payment_method', 'locking', 'awaiting_buyer_authorization', 'placing', 'completed'];

function InlineCode({ children }: { children: React.ReactNode }) {
  return <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">{children}</code>;
}

const VALID_TABS = new Set(['quickstart', 'buy', 'sandbox', 'sdk', 'api', 'mcp', 'reference', 'standards']);

const normalizeDocsTab = (tab: string | null) => {
  if (!tab) {
    return null;
  }

  if (tab === 'channels') {
    return 'standards';
  }

  // Older links and the onboarding checklist call the agent-doors tab "connect" / "ucp".
  if (tab === 'connect' || tab === 'ucp') {
    return 'mcp';
  }

  return VALID_TABS.has(tab) ? tab : null;
};

const STANDARD_STATUS_LABELS = {
  live: 'Live · self-serve',
  partner_access: 'Partner access',
  internal_beta: 'Internal beta',
} as const;

const STANDARD_STATUS_TONES = {
  live: 'success',
  partner_access: 'warning',
  internal_beta: 'neutral',
} as const;

const STANDARD_KIND_LABELS = {
  channel_standard: 'Channel standard',
  protocol_layer: 'Protocol layer',
} as const;

const STANDARD_AUDIENCE_LABELS = {
  external_partners: 'External partners',
  technical_partners_internal: 'Technical partners / internal',
} as const;

export default function DocsPage() {
  const router = useRouter();
  const [selectedTab, setSelectedTab] = useState('quickstart');
  const sandboxTab = SANDBOX_ENABLED && (selectedTab === 'sandbox' || selectedTab === 'quickstart');
  const [integrationStatus, setIntegrationStatus] = useState<any>(null);
  const [developerEndpoints, setDeveloperEndpoints] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [integrationUnavailable, setIntegrationUnavailable] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem('agent_token');
    if (!token) {
      const sandbox = SANDBOX_ENABLED && window.location.search === '?tab=sandbox';
      router.replace(sandbox ? '/login?next=sandbox-docs' : '/login');
      return;
    }

    if (typeof window !== 'undefined') {
      const tab = normalizeDocsTab(new URLSearchParams(window.location.search).get('tab'));
      if (tab) {
        setSelectedTab(tab);

        const url = new URL(window.location.href);
        url.searchParams.set('tab', tab);
        window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
      }
    }

    void loadDocsState();
  }, [router]);

  const handleTabChange = (tab: string) => {
    const normalized = normalizeDocsTab(tab);
    if (!normalized) {
      return;
    }

    setSelectedTab(normalized);

    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (normalized === 'quickstart') {
        url.searchParams.delete('tab');
      } else {
        url.searchParams.set('tab', normalized);
      }
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }
  };

  const loadDocsState = async () => {
    try {
      setLoading(true);
      const agentId = localStorage.getItem('agent_id');
      const [integrationResult, endpointsResult] = await Promise.allSettled([
        agentId ? agentApi.getIntegrationStatus(agentId) : Promise.resolve(null),
        agentApi.getDeveloperEndpoints(),
      ]);

      if (integrationResult.status === 'fulfilled') {
        setIntegrationStatus(integrationResult.value);
        setIntegrationUnavailable(false);
      } else {
        logError('Failed to load docs integration status:', integrationResult.reason);
        setIntegrationStatus(null);
        setIntegrationUnavailable(true);
      }

      if (endpointsResult.status === 'fulfilled') {
        setDeveloperEndpoints(Array.isArray(endpointsResult.value?.endpoints) ? endpointsResult.value.endpoints : []);
      } else {
        logError('Failed to load developer endpoints:', endpointsResult.reason);
        setDeveloperEndpoints([]);
      }
    } finally {
      setLoading(false);
    }
  };

  const docsMetrics = useMemo(
    () => [
      {
        label: 'API connection',
        value: integrationUnavailable ? 'Unavailable' : integrationStatus?.api_connected ? 'Connected' : 'Pending',
        tone: integrationUnavailable ? ('neutral' as const) : integrationStatus?.api_connected ? ('success' as const) : ('warning' as const),
        icon: <Cable className="h-5 w-5" />,
        hint: integrationUnavailable ? 'Integration status unavailable' : 'Backend connection status',
      },
      {
        label: 'REST-orderable merchants',
        value: integrationUnavailable ? 'Unavailable' : integrationStatus?.connected_merchants ?? 0,
        tone: integrationUnavailable ? ('neutral' as const) : ('info' as const),
        icon: <BookOpen className="h-5 w-5" />,
        hint: integrationUnavailable ? 'Integration status unavailable' : 'Portal-integrated, for the REST order call. Most merchants are on the MCP / UCP doors.',
      },
      {
        label: 'Documented endpoints',
        value: developerEndpoints.length || 'Unavailable',
        tone: developerEndpoints.length > 0 ? ('neutral' as const) : ('warning' as const),
        icon: <FileCode2 className="h-5 w-5" />,
        hint: developerEndpoints.length > 0 ? 'Runtime-derived from the agent API surface' : 'Endpoint registry unavailable',
      },
    ],
    [developerEndpoints.length, integrationStatus, integrationUnavailable],
  );

  return (
    <div className="min-h-screen bg-transparent">
      <PageHeader
        title="Docs"
        description="Start with a search. Compare offers with MerchPaz, then request buyer approval with AgenPaz."
        badge={sandboxTab ? <StatusBadge tone="info">Sandbox</StatusBadge> : <StatusBadge tone="neutral">Integration</StatusBadge>}
        meta={
          sandboxTab ? null : loading ? (
            <StatusBadge tone="neutral">Loading status</StatusBadge>
          ) : integrationUnavailable ? (
            <StatusBadge tone="warning">Status unavailable</StatusBadge>
          ) : (
            <StatusBadge tone="neutral">
              Last sync {integrationStatus?.last_sync ? new Date(integrationStatus.last_sync).toLocaleTimeString() : 'Unavailable'}
            </StatusBadge>
          )
        }
        actions={
          <>
            <Link
              href={sandboxTab ? "/sandbox" : "/api-keys"}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--portal-accent)] px-4 py-2.5 text-sm font-medium text-white hover:bg-[var(--portal-accent-strong)]"
            >
              <KeyRound className="h-4 w-4" />
              <span>{sandboxTab ? "Open sandbox" : "Manage API keys"}</span>
            </Link>
            {!sandboxTab && <button
              onClick={() => void loadDocsState()}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--portal-border-strong)] bg-[var(--portal-surface)] px-3 py-2 text-sm font-medium text-[var(--portal-fg-muted)] hover:bg-[var(--portal-surface-muted)]"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>}
          </>
        }
      />

      <div className="space-y-6 px-6 py-6">
        {!sandboxTab && <>
          {integrationUnavailable ? (
            <InlineNotice tone="warning" title="Integration status is temporarily unavailable">
              The docs content below is still usable, but live integration status could not be loaded from the backend.
            </InlineNotice>
          ) : null}

          <div className="grid gap-4 md:grid-cols-3">
            {docsMetrics.map((metric) => (
              <MetricCard
                key={metric.label}
                label={metric.label}
                value={metric.value}
                hint={metric.hint}
                tone={metric.tone}
                icon={metric.icon}
              />
            ))}
          </div>
        </>}
        <InlineNotice title="Building with a coding agent?">
          Give it <a href="/llms.txt" className="font-medium underline">https://developer.pivota.cc/llms.txt</a>. It covers connecting, searching, buying and going live in plain text, and needs no sign-in.
        </InlineNotice>
        <ConsoleTabs
          items={[
            { id: 'quickstart', label: 'Quickstart', icon: <BookOpen className="h-4 w-4" /> },
            { id: 'buy', label: 'Buy with AgenPaz', icon: <ShoppingBag className="h-4 w-4" /> },
            { id: 'sandbox', label: 'Sandbox', icon: <FlaskConical className="h-4 w-4" /> },
            { id: 'sdk', label: 'SDK & starter', icon: <Package className="h-4 w-4" /> },
            { id: 'api', label: 'REST API', icon: <Braces className="h-4 w-4" /> },
            { id: 'mcp', label: 'MCP & UCP', icon: <Cable className="h-4 w-4" /> },
            { id: 'standards', label: 'Standards & Protocols', icon: <Globe2 className="h-4 w-4" /> },
            { id: 'reference', label: 'API Reference', icon: <FileCode2 className="h-4 w-4" /> },
          ]}
          activeId={selectedTab}
          onChange={handleTabChange}
        />

        {selectedTab === 'quickstart' && SANDBOX_ENABLED ? (
          <div className="grid gap-5 xl:grid-cols-2">
            <SurfaceCard className="p-5">
              <SectionHeader title="Test your integration" description="Use a separate key for all sandbox calls." />
              <ol className="mt-4 space-y-4 text-sm leading-6 text-[var(--portal-fg-muted)]">
                <li><Link href="/sandbox" className="font-medium text-[var(--portal-accent)]">1. Set up your sandbox</Link>
                  <p>Save the test key when it appears. {SANDBOX_BROWSER_SEARCH && 'Select Run test search. '}For the terminal, set SANDBOX_AGENT_KEY locally.</p>
                </li>
                <li><a href={merchGuide} className="font-medium text-[var(--portal-accent)]">2. Compare offers with MerchPaz</a>
                  <p>Use get_offers to compare sellers for the same item. <a className="underline" href={referralDemo}>Practice a referral</a> without generating earnings.</p>
                </li>
                <li><a href={purchaseGuide} className="font-medium text-[var(--portal-accent)]">3. Simulate a purchase with AgenPaz</a>
                  <p>Choose Find test item in the sandbox. Register a test issuer, have the buyer approve and check get_order for completed.</p>
                </li>
                <li><Link href="/sandbox#go-live" className="font-medium text-[var(--portal-accent)]">4. Request live access</Link>
                  <p>{GO_LIVE_ENABLED ? 'Finish the checks on the Go live page. Purchases then open on their own, with no review.' : 'Production checkout is by invitation, for approved agents and stores.'}</p>
                </li>
              </ol>
            </SurfaceCard>
            <SurfaceCard className="min-w-0 p-5">
              <SectionHeader title="Search the sandbox" description="This read-only call needs your test key. No buyer token is required." />
              <div className="mt-4"><CodePanel code={SANDBOX_SEARCH_CURL} language="curl" /></div>
              <p className="mt-4 text-sm leading-6 text-[var(--portal-fg-muted)]">
                Check for an RPC error or <InlineCode>result.isError</InlineCode> even on HTTP 200.
                Confirm <InlineCode>result._meta.sandbox</InlineCode> is true.
                Parse the JSON in <InlineCode>result.content[0].text</InlineCode> to read the products.
              </p>
            </SurfaceCard>
          </div>
        ) : selectedTab === 'quickstart' ? (
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
            <SurfaceCard className="p-5">
              <SectionHeader
                title="Quickstart"
                description="Five steps from a key to a webhook-confirmed order, on the MCP door."
              />
              <div className="mt-5 space-y-3">
                {[
                  'Create a production key and keep it on your server, out of source control.',
                  'Make the first call on the right: search_catalog on the MCP door. It needs only your key.',
                  'Get live offers for a product id from search with get_offers. Offers carry the price and the merchant you check out with.',
                  'Create and complete a checkout session (create_checkout_session, then complete_checkout_session). Checkout needs a verified end user: see Agent doors → Buyer identity.',
                  'Add a webhook endpoint for order and refund updates, and send a test event before real traffic.',
                ].map((step, index) => (
                  <div key={step} className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">Step {index + 1}</p>
                    <p className="mt-2 text-sm leading-6 text-[var(--portal-fg-muted)]">{step}</p>
                  </div>
                ))}
              </div>
            </SurfaceCard>

            <SurfaceCard className="p-5">
              <SectionHeader
                title="First call"
                description="The same call as Home: search the catalog across merchants with your key."
              />
              <div className="mt-5">
                <CodePanel code={FIRST_CALL} language="curl" />
              </div>
              <p className="mt-4 text-sm leading-6 text-[var(--portal-fg-muted)]">
                Using REST instead? <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">GET /agent/v1/merchants</code> lists the merchants integrated through the Pivota merchant portal that your key can order from over REST. Most merchants are not portal-integrated: list them with <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">GET /merchants?scope=protocol</code> (one row per merchant domain and market, with its checkout routes) and buy from them on the UCP door (Agent doors tab), not the REST order call. REST search results from those merchants carry <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">merchant_id: &quot;external_seed&quot;</code>, which the order call refuses.
              </p>
            </SurfaceCard>
          </div>
        ) : null}

        {selectedTab === 'buy' ? <PurchaseGuide /> : null}

        {selectedTab === 'sandbox' ? (
          <div className="space-y-6">
            <SurfaceCard className="p-5">
              <SectionHeader
                title="AgenPaz sandbox"
                description="Build and test a full purchase before you touch production."
                action={<StatusBadge tone="warning">Simulated purchases</StatusBadge>}
              />
              <p className="mt-4 text-sm leading-6 text-[var(--portal-fg-muted)]">
                {SANDBOX_ENABLED ? (
                  <><a className="underline" href={purchaseGuide}>Try the sample buyer and checkout tutorial.</a> Test MCP calls against a copy of the catalog. No card is charged and no order reaches a store. A successful <InlineCode>search_catalog</InlineCode> call returns products with <InlineCode>result._meta.sandbox</InlineCode> set to <InlineCode>true</InlineCode>.</>
                ) : (
                  <>The Pivota partner sandbox runs the same MCP calls as production against a copy of our catalog. Purchases run end to end but are simulated: no card is charged, no store order is placed, and sandbox tool results carry <InlineCode>_meta.sandbox: true</InlineCode>.</>
                )}
              </p>
              <div className="mt-5 grid gap-3 xl:grid-cols-2">
                <InlineNotice tone="warning" title="Send the buyer's shipping address in start_purchase">
                  The sandbox payment page does not collect one. Without it, the page tells the buyer to go back to the chat and add it.
                </InlineNotice>
                <InlineNotice tone="warning" title="Use the merchant_id that get_product accepts">
                  Search and <InlineCode>get_offers</InlineCode> list some products under merchant id <InlineCode>external_seed</InlineCode>. <InlineCode>get_product</InlineCode> and <InlineCode>start_purchase</InlineCode> need the product&apos;s own seller id; sent <InlineCode>external_seed</InlineCode>, they answer <InlineCode>NO_MERCHANT_OFFER</InlineCode>.
                </InlineNotice>
              </div>
            </SurfaceCard>

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
              <SurfaceCard className="p-5">
                <SectionHeader
                  title="What you need first"
                  description={SANDBOX_ENABLED ? 'Start with a key for search. Add buyer identity when you test checkout.' : 'Two things, both set up with Pivota before your first call.'}
                />
                <div className="mt-5 space-y-3">
                  <div className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4 text-sm leading-6 text-[var(--portal-fg-muted)]">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">Sandbox agent and key</p>
                    <p className="mt-2">
                      {SANDBOX_ENABLED ? (
                        <><Link href="/sandbox" className="font-medium text-[var(--portal-accent)]">Open sandbox</Link> to set up your test agent. Save the <InlineCode>ak_test_</InlineCode> key when it appears. The portal shows it only once.</>
                      ) : (
                        <>A sandbox agent id and an <InlineCode>ak_test_</InlineCode> key (<InlineCode>ak_test_</InlineCode> plus 64 hex characters). Pivota sends you both.</>
                      )}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4 text-sm leading-6 text-[var(--portal-fg-muted)]">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">{SANDBOX_ENABLED ? 'Buyer identity for checkout' : 'Your buyer-token issuer, registered by us'}</p>
                    <p className="mt-2">
                      {SANDBOX_ENABLED ? (
                        <>In <Link href="/sandbox" className="font-medium text-[var(--portal-accent)]">Sandbox</Link>, register your issuer, public HTTPS JWKS URL and audience. Match the buyer token’s <InlineCode>iss</InlineCode> and <InlineCode>aud</InlineCode> exactly. Use a separate signing key for tests.</>
                      ) : (
                        <>Send us <InlineCode>issuer</InlineCode> (exactly your tokens&apos; <InlineCode>iss</InlineCode>), <InlineCode>jwks_uri</InlineCode> (https) and <InlineCode>audience</InlineCode>. There is no portal sign-in for the sandbox, so we register it for you. Use a separate signing key for the sandbox if you can.</>
                      )}
                    </p>
                  </div>
                </div>
              </SurfaceCard>

              <SurfaceCard className="p-5">
                <SectionHeader title="Endpoint and auth" description="MCP over HTTP, JSON-RPC 2.0: initialize, tools/list and tools/call." />
                <div className="mt-5 space-y-3">
                  <div className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">Sandbox endpoint</p>
                    <p className="mt-2 break-all font-mono text-sm text-[var(--portal-fg)]">{SANDBOX_MCP_URL}</p>
                    <p className="mt-2 text-sm leading-6 text-[var(--portal-fg-muted)]">
                      Buyer pages are on <InlineCode>{SANDBOX_BUYER_PAGES}</InlineCode>.
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4 text-sm leading-6 text-[var(--portal-fg-muted)]">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">Key header</p>
                    <p className="mt-2">
                      Send the key on every call as <InlineCode>X-Agent-API-Key: &lt;key&gt;</InlineCode> or <InlineCode>Authorization: Bearer &lt;key&gt;</InlineCode>. <InlineCode>x-api-key</InlineCode> is refused with 401.
                    </p>
                    <p className="mt-2">
                      The sandbox accepts only <InlineCode>ak_test_</InlineCode> keys. <InlineCode>ak_live_</InlineCode> keys are refused there, and keys issued in the isolated sandbox are refused in production.
                    </p>
                  </div>
                </div>
                <div className="mt-4">
                  <CodePanel code={SANDBOX_EXAMPLES.toolsList} language="curl" />
                </div>
              </SurfaceCard>
            </div>

            <SurfaceCard className="p-5">
              <SectionHeader
                title="Buyer token"
                description="Send it as X-Agent-User-JWT on every buyer call, next to your key."
              />
              <div className="mt-5 grid gap-3 xl:grid-cols-4">
                <div className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4 text-sm leading-6 text-[var(--portal-fg-muted)]">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">Signing</p>
                  <p className="mt-2">Use a registered signing algorithm. The portal defaults to RS256 and ES256. Include a matching kid for a JWKS with multiple keys.</p>
                </div>
                <div className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4 text-sm leading-6 text-[var(--portal-fg-muted)]">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">Claims</p>
                  <p className="mt-2">
                    <InlineCode>iss</InlineCode> and <InlineCode>aud</InlineCode> must match your registration. Set <InlineCode>iat</InlineCode> and <InlineCode>exp</InlineCode>.
                  </p>
                </div>
                <div className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4 text-sm leading-6 text-[var(--portal-fg-muted)]">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">Buyer id</p>
                  <p className="mt-2">
                    Keep <InlineCode>sub</InlineCode> stable per buyer. Sign a session ID in <InlineCode>sid</InlineCode> and reuse it for all calls on this order.
                  </p>
                </div>
                <div className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4 text-sm leading-6 text-[var(--portal-fg-muted)]">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">Without a token or sid</p>
                  <p className="mt-2">
                    <InlineCode>start_purchase</InlineCode> answers <InlineCode>USER_AUTH_REQUIRED</InlineCode>. A valid token with no <InlineCode>sid</InlineCode> is refused too, and a buyer reference header alone is not enough.
                  </p>
                </div>
              </div>
            </SurfaceCard>

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
              <SurfaceCard className="p-5">
                <SectionHeader
                  title="Make a sandbox purchase"
                  description="Five steps. After each page you hand the buyer, check the purchase status with get_order before the next step."
                />
                <div className="mt-5 space-y-3">
                  <div className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4 text-sm leading-6 text-[var(--portal-fg-muted)]">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">Step 1 · Choose a test item</p>
                    <p className="mt-2">
                      {SANDBOX_ENABLED && <>Use <Link href="/sandbox" className="underline">Find test item</Link> for a verified US example. </>}
                      Compare prices with <InlineCode>get_offers</InlineCode>. A referral link marked <InlineCode>affiliate_outbound</InlineCode> opens a store. Never follow that link for a simulation.
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4 text-sm leading-6 text-[var(--portal-fg-muted)]">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">Step 2 · get_product</p>
                    <p className="mt-2">
                      Send its current price as <InlineCode>expected_unit_price_minor</InlineCode>. The search price can differ, and a changed price is refused.
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4 text-sm leading-6 text-[var(--portal-fg-muted)]">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">Step 3 · start_purchase</p>
                    <p className="mt-2">
                      Send <InlineCode>idempotency_key</InlineCode>, <InlineCode>merchant_id</InlineCode>, <InlineCode>product_id</InlineCode>, <InlineCode>quantity</InlineCode>, <InlineCode>expected_unit_price_minor</InlineCode>, <InlineCode>expected_currency</InlineCode>, <InlineCode>consent_version</InlineCode>, <InlineCode>customer_email</InlineCode> and <InlineCode>shipping_address</InlineCode> (<InlineCode>name</InlineCode>, <InlineCode>phone</InlineCode>, <InlineCode>address_line1</InlineCode>, <InlineCode>city</InlineCode>, <InlineCode>state</InlineCode>, <InlineCode>postal_code</InlineCode>, <InlineCode>country</InlineCode>).
                    </p>
                    <p className="mt-2">
                      Send <InlineCode>phone</InlineCode> in international format for every country: <InlineCode>+</InlineCode>, the country code, then the number, for example <InlineCode>+14155550100</InlineCode> or <InlineCode>+6561234567</InlineCode>. If the buyer leaves out the country code, ask for it instead of guessing.
                    </p>
                    <p className="mt-2">
                      <InlineCode>variant_id</InlineCode> is required when <InlineCode>get_product</InlineCode> lists more than one variant: send that variant&apos;s id, a digit string. <InlineCode>consent_version</InlineCode> is a short tag, at most 32 characters, naming the version of <em>your</em> purchase terms the buyer accepted; it is recorded with the purchase. Reuse an idempotency key only for an identical retry. Save the returned order ID.
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4 text-sm leading-6 text-[var(--portal-fg-muted)]">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">Step 4 · get_order</p>
                    <p className="mt-2">
                      Poll <InlineCode>get_order</InlineCode>, waiting <InlineCode>poll_after_seconds</InlineCode> between polls. There are no webhooks in the sandbox.
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4 text-sm leading-6 text-[var(--portal-fg-muted)]">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">Step 5 · hand the buyer each next_action</p>
                    <p className="mt-2">
                      <span className="font-semibold text-[var(--portal-fg)]">Card setup</span> (<InlineCode>card_binding</InlineCode>): an <InlineCode>action_url</InlineCode> on <InlineCode>sandbox.agenpaz.com</InlineCode>. The buyer accepts the terms, then on our payment partner&apos;s hosted page sets up a passkey and adds a test card. A new buyer or a new device may be asked for a one-time code first. The link is per buyer and works once (reopening it shows &quot;session already used&quot;), and it expires after about 15 minutes.
                    </p>
                    <p className="mt-2">
                      <span className="font-semibold text-[var(--portal-fg)]">Approval</span>: an <InlineCode>action_url</InlineCode> on <InlineCode>sandbox.agenpaz.com</InlineCode> that opens the approval page. The buyer approves the quoted total before <InlineCode>next_action.expires_at</InlineCode>.
                    </p>
                    <p className="mt-2">
                      After each page, go back to Step 4 and poll until the state moves on. In a mobile app, open these pages in an in-app browser tab or the system browser, not an embedded WebView, so the passkey works.
                    </p>
                  </div>
                </div>
              </SurfaceCard>

              <div className="space-y-6">
                <SurfaceCard className="p-5">
                  <SectionHeader title="start_purchase" description="Placeholders throughout. variant_id is needed only when get_product lists more than one variant." />
                  <div className="mt-5">
                    <CodePanel code={SANDBOX_EXAMPLES.startPurchase} language="curl" />
                  </div>
                </SurfaceCard>

                <SurfaceCard className="p-5">
                  <SectionHeader title="Purchase states" description="What get_order reports as a sandbox purchase moves along." />
                  <div className="mt-5 flex flex-wrap items-center gap-2 text-sm text-[var(--portal-fg-subtle)]">
                    {SANDBOX_ORDER_STATES.map((state, index) => (
                      <span key={state} className="inline-flex items-center gap-2">
                        {index > 0 ? <span aria-hidden="true">→</span> : null}
                        <InlineCode>{state}</InlineCode>
                      </span>
                    ))}
                  </div>
                  <div className="mt-4 space-y-3">
                    {[
                      <>Only a completed order confirms success. A sandbox purchase has no store order ID.</>,
                      <>
                        <InlineCode>get_order</InlineCode> reports <InlineCode>our_price_minor</InlineCode>, <InlineCode>quoted_total_minor</InlineCode>, <InlineCode>shipping_minor</InlineCode>, <InlineCode>tax_minor</InlineCode> and <InlineCode>final_total_minor</InlineCode> in <InlineCode>totals</InlineCode>. Shipping can exceed the item price.
                      </>,
                      <>A cold search can take over 30 seconds. Allow at least 45 seconds for search. Retry a timeout once.</>,
                    ].map((item, index) => (
                      <div key={index} className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4 text-sm leading-6 text-[var(--portal-fg-muted)]">
                        {item}
                      </div>
                    ))}
                  </div>
                </SurfaceCard>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
              <SurfaceCard className="p-5">
                <SectionHeader title="Sandbox test cards and one-time code" description="For the card setup page." />
                <p className="mt-5 text-sm leading-6 text-[var(--portal-fg-muted)]">
                  {SANDBOX_ENABLED
                    ? <>Open the <Link href="/sandbox#test-card" className="underline">test card guide</Link> in your sandbox. Use only the supplied test card and code.</>
                    : <>Email us for the <a className="underline" href="mailto:contact@pivota.cc?subject=Sandbox%20test%20card%20guide">Pivota test guide</a>.</>} A returning buyer may be asked only for a passkey; a new buyer or a new device may be asked for a one-time code first.
                </p>
              </SurfaceCard>

              <SurfaceCard className="p-5">
                <SectionHeader title="Go live" description={GO_LIVE_ENABLED
                  ? 'Register and finish the checks on the Go live page: live purchases then open on their own. US, Canada, Hong Kong and Japan.'
                  : 'The pilot is by invitation for approved agents and stores.'} />
                <div className="mt-5 space-y-3">
                  {[
                    {
                      label: 'Before you switch',
                      body: GO_LIVE_ENABLED
                        ? <>Verify that <InlineCode>get_order</InlineCode> reports <InlineCode>completed</InlineCode> in the sandbox. Your <Link href="/go-live" className="underline">Go live</Link> page shows each check and when your agent is live.</>
                        : <>Verify that <InlineCode>get_order</InlineCode> reports <InlineCode>completed</InlineCode>. <a href={activationRequest} className="underline">Request live checkout access</a> before sending real orders.</>,
                    },
                    {
                      label: 'Key',
                      body: (
                        <>
                          Use an <InlineCode>ak_live_</InlineCode> key from{' '}
                          <Link href="/api-keys" className="font-medium text-[var(--portal-accent)] hover:text-[var(--portal-accent-strong)]">
                            API keys
                          </Link>
                          .
                        </>
                      ),
                    },
                    {
                      label: 'Endpoint',
                      body: <>Call <InlineCode>{PRODUCTION_MCP_URL}</InlineCode>.</>,
                    },
                    {
                      label: 'Buyer identity',
                      body: (
                        <>
                          Register your production issuer yourself under{' '}
                          <Link href="/settings" className="font-medium text-[var(--portal-accent)] hover:text-[var(--portal-accent-strong)]">
                            Settings → Buyer identity
                          </Link>
                          .
                        </>
                      ),
                    },
                  ].map((item) => (
                    <div key={item.label} className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4 text-sm leading-6 text-[var(--portal-fg-muted)]">
                      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">{item.label}</p>
                      <p className="mt-2">{item.body}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-4 rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4 text-sm leading-6 text-[var(--portal-fg-muted)]">
                  <p className="font-semibold text-[var(--portal-fg)]">Reference</p>
                  <div className="mt-2 flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => handleTabChange('mcp')}
                      className="inline-flex items-center gap-1 font-medium text-[var(--portal-accent)] hover:text-[var(--portal-accent-strong)]"
                    >
                      <Cable className="h-3.5 w-3.5" />
                      <span>Agent doors and buyer identity</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTabChange('reference')}
                      className="inline-flex items-center gap-1 font-medium text-[var(--portal-accent)] hover:text-[var(--portal-accent-strong)]"
                    >
                      <FileCode2 className="h-3.5 w-3.5" />
                      <span>API reference</span>
                    </button>
                  </div>
                </div>
              </SurfaceCard>
            </div>
          </div>
        ) : null}

        {selectedTab === 'sdk' ? (
          <div className="space-y-4">
            <InlineNotice tone="warning" title="Legacy packages">
              The PyPI package <InlineCode>pivota-agent</InlineCode> is unmaintained and points to a retired host.
              Use direct API calls for new integrations.
            </InlineNotice>
            {SANDBOX_ENABLED && <SurfaceCard className="p-5">
              <SectionHeader title="Node.js starter" description="Use Node.js 20 or newer. Download and review the script, then run it in a private directory." />
              <div className="my-4 flex flex-wrap gap-4 text-sm">
                <a className="underline" href={starter}>Download pivota-sandbox.mjs</a>
                <a className="underline" href={purchaseGuide}>Follow the buyer and checkout tutorial</a>
              </div>
              <p className="my-3 text-sm">{previewDescription}</p>
              <CodePanel code={offlinePreview} language="shell" />
              <p className="my-3 text-sm">For a verified sandbox purchase, create a signing key for the test buyer.</p>
              <CodePanel code="node pivota-sandbox.mjs init" language="shell" />
              <p className="mt-4 text-sm">Host only <InlineCode>pivota-sandbox.jwks.json</InlineCode> over HTTPS.
                Register the printed issuer and audience in <Link className="underline" href="/sandbox">Sandbox</Link>. Keep private keys local.</p>
            </SurfaceCard>}
            {SANDBOX_ENABLED && <SurfaceCard className="min-w-0 p-5">
              <SectionHeader title="Python sandbox search" description="Use Python 3 and set SANDBOX_AGENT_KEY locally. This read-only example uses the standard library." />
              <div className="mt-4"><CodePanel code={SANDBOX_EXAMPLES.python} language="python" /></div>
            </SurfaceCard>}
            <SurfaceCard className="p-5">
              <SectionHeader title="Production REST" description="For approved production integrations, start with the documented REST requests." />
              <button type="button" className="mt-3 text-sm underline" onClick={() => handleTabChange('api')}>View REST API</button>
            </SurfaceCard>
          </div>
        ) : null}

        {selectedTab === 'api' ? (
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
            <SurfaceCard className="p-5">
              <SectionHeader title="REST API" description="Base URL, auth header, and the flows most teams use first." />
              <div className="mt-5 space-y-4">
                <div className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">Base URL</p>
                  <p className="mt-2 break-all font-mono text-sm text-[var(--portal-fg)]">{API_BASE}</p>
                </div>
                <div className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">Authentication</p>
                  <p className="mt-2 text-sm text-[var(--portal-fg-muted)]">
                    Send your key in the <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">X-API-Key</code> header for authenticated requests.
                  </p>
                </div>
                <div className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">Webhook headers</p>
                  <p className="mt-2 text-sm text-[var(--portal-fg-muted)]">
                    Pivota sends <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">X-Pivota-Event</code>, <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">X-Pivota-Delivery</code>, <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">X-Pivota-Timestamp</code>, and <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">X-Pivota-Signature</code>.
                  </p>
                </div>
              </div>
            </SurfaceCard>

            <div className="space-y-6">
              <SurfaceCard className="p-5">
                <SectionHeader title="Create order" description="Every order needs a live quote first: request one, then pass its quote_id. Without it the order call returns 400 QUOTE_REQUIRED_BEFORE_PURCHASE." />
                <div className="mt-5 space-y-4">
                  <CodePanel code={REST_EXAMPLES.quotePreview} language="curl" />
                  <CodePanel code={REST_EXAMPLES.orderCreate} language="curl" />
                </div>
              </SurfaceCard>

              <SurfaceCard className="p-5">
                <SectionHeader title="Verify webhook signatures" description="Use the timestamp plus raw body when verifying webhook authenticity." />
                <div className="mt-5">
                  <CodePanel code={REST_EXAMPLES.webhookVerification} language="typescript" />
                </div>
                <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-4 text-sm text-amber-800">
                  Pivota returns the full webhook signing secret only once, at the moment you rotate it in the developer portal. After that, the portal shows only masked last-4 values. If the full secret was not saved, rotate again to generate a new one.
                </div>
                <div className="mt-4 rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4 text-sm text-[var(--portal-fg-muted)]">
                  Automatic retries occur for timeouts, network errors, <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">408</code>, <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">429</code>, and <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">5xx</code> responses. Non-retryable <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">4xx</code> responses are marked failed immediately.
                </div>
              </SurfaceCard>
            </div>
          </div>
        ) : null}

        {selectedTab === 'mcp' ? (
          <div className="space-y-6">
            <SurfaceCard className="p-5">
              <SectionHeader
                title="Connect your agent"
                description="Your portal key opens every hosted door. Pick the one that matches how your agent talks; they all read the same catalog and share the same checkout safeguards."
              />
              <div className="mt-5 grid gap-4 xl:grid-cols-2">
                {agentDoors.map((door) => (
                  <div key={door.id} className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-[var(--portal-fg)]">{door.label}</p>
                      <StatusBadge tone={door.id === 'public_read' ? 'neutral' : 'success'}>
                        {door.id === 'public_read' ? 'No key needed' : 'Works with your key'}
                      </StatusBadge>
                    </div>
                    <p className="mt-2 break-all font-mono text-sm text-[var(--portal-fg)]">{door.endpoint}</p>
                    <p className="mt-2 text-sm leading-6 text-[var(--portal-fg-muted)]">{door.bestFor}</p>
                    <dl className="mt-3 grid gap-2 text-sm">
                      <div>
                        <dt className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">Transport</dt>
                        <dd className="mt-1 text-[var(--portal-fg-muted)]">{door.transport}</dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">Auth</dt>
                        <dd className="mt-1 font-mono text-xs text-[var(--portal-fg)]">{door.auth}</dd>
                      </div>
                      {door.tools.length > 0 ? (
                        <div>
                          <dt className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">Tools ({door.tools.length})</dt>
                          <dd className="mt-1 flex flex-wrap gap-1.5">
                            {door.tools.map((tool) => (
                              <code key={tool} className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">
                                {tool}
                              </code>
                            ))}
                          </dd>
                        </div>
                      ) : null}
                      {door.discovery?.length ? (
                        <div>
                          <dt className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">Discovery</dt>
                          <dd className="mt-1 flex flex-wrap gap-3">
                            {door.discovery.map((item) => (
                              <a
                                key={item.href}
                                href={item.href}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-sm font-medium text-[var(--portal-accent)] hover:text-[var(--portal-accent-strong)]"
                              >
                                <span>{item.label}</span>
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            ))}
                          </dd>
                        </div>
                      ) : null}
                    </dl>
                  </div>
                ))}
              </div>
              <div className="mt-4 rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4 text-sm leading-6 text-[var(--portal-fg-muted)]">
                <p className="font-semibold text-[var(--portal-fg)]">Discovery and checkout use the same endpoint.</p>
                <p className="mt-1">
                  Pick one MCP door and do the whole journey there. On the UCP door, <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">search_catalog</code> and <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">get_product</code> and then <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">create_checkout</code> → <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">update_checkout</code> → <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">complete_checkout</code> are all calls to <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">{UCP_RESOURCE}</code>. The REST purchase lane (cart/validate → quotes/preview → checkout/intents) is a separate flow with its own quotes; its ids are not interchangeable with MCP checkout ids. Discovery works on your key alone; checkout also needs a verified end user (below).
                </p>
              </div>
            </SurfaceCard>

            <div className="grid gap-6 xl:grid-cols-2">
              <SurfaceCard className="p-5">
                <SectionHeader title="1. List the tools" description="Replace the placeholder with the key from API keys. A 200 with a tools array means you are connected." />
                <div className="mt-5">
                  <CodePanel code={DOOR_EXAMPLES.ucpToolsList} language="curl" />
                </div>
              </SurfaceCard>
              <SurfaceCard className="p-5">
                <SectionHeader
                  title="2. Search the catalog"
                  description="UCP nests the query under catalog. Prices in filters are minor units of context.currency; the response is the spec catalog_search envelope with a cursor for the next page."
                />
                <div className="mt-5">
                  <CodePanel code={DOOR_EXAMPLES.ucpSearch} language="curl" />
                </div>
              </SurfaceCard>
              <SurfaceCard className="p-5">
                <SectionHeader title="3. Read one product" description="Use an id from the search results." />
                <div className="mt-5">
                  <CodePanel code={DOOR_EXAMPLES.ucpGetProduct} language="curl" />
                </div>
              </SurfaceCard>
              <SurfaceCard className="p-5">
                <SectionHeader
                  title="4. Add the decision layer (native door)"
                  description="get_intel, get_alternatives and get_offers return reviewed reasons, alternatives and cross-merchant offers for a product you already found. When the buyer describes a need instead of naming a product, recommend_products returns a ranked shortlist with the reasons each one fits."
                />
                <div className="mt-5">
                  <CodePanel code={DOOR_EXAMPLES.mcpIntel} language="curl" />
                </div>
              </SurfaceCard>
            </div>

            <SearchAnswerGuide />

            <SurfaceCard className="p-5">
              <SectionHeader
                title="Buyer identity for checkout"
                description="Catalog and insights reads run on your key alone. Everything under checkout and orders — create/update/get/complete_checkout on UCP, and get_order, cancel_checkout_session, create_payment_link on the native door — is refused with USER_AUTH_REQUIRED until the call carries a verified end user and a verified checkout session. There are two ways to provide them. If your agent already signs in its own users, send your own user token (next section). Otherwise use Pivota OAuth: your agent registers once, then each user signs in with Pivota and you hold a per-user token."
              />
              <div className="mt-5 grid gap-4 xl:grid-cols-3">
                <div className="space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">Register your agent once</p>
                  <CodePanel code={DOOR_EXAMPLES.oauthRegister} language="curl" />
                  <p className="text-sm leading-6 text-[var(--portal-fg-muted)]">
                    Returns a <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">client_id</code>. Public client + PKCE; no secret to store.
                  </p>
                </div>
                <div className="space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">Per user: authorize</p>
                  <CodePanel code={DOOR_EXAMPLES.oauthAuthorize} language="url" />
                  <p className="text-sm leading-6 text-[var(--portal-fg-muted)]">
                    <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">resource</code> is required and must match the door exactly. PKCE S256 is required. The user signs in on Pivota and is redirected back with a code.
                  </p>
                </div>
                <div className="space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">Exchange, then call with Bearer</p>
                  <CodePanel code={DOOR_EXAMPLES.oauthToken} language="curl" />
                  <CodePanel code={DOOR_EXAMPLES.bearerCall} language="curl" />
                  <p className="text-sm leading-6 text-[var(--portal-fg-muted)]">
                    Two things matter beyond the token: the <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">Mcp-Session-Id</code> header, which must stay the same across create → update → complete for one checkout (used when the access token carries no session claim; on the own-users path below the header is not read at all), and a client-generated <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">meta[&quot;idempotency-key&quot;]</code> on every state-changing call (Pivota never generates one — that is what makes a retry return the original result instead of a second quote). A bearer token gets you quote, update and read; <em>completing a charge</em> additionally requires payment authorization.
                  </p>
                </div>
              </div>
              <div className="mt-4 grid gap-3 xl:grid-cols-3">
                <div className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4 text-sm leading-6 text-[var(--portal-fg-muted)]">
                  The bearer token is both the channel credential and the user identity: do not also send your API key on that request. Mint one token per door (<code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">resource=…/ucp/mcp</code> or <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">…/mcp</code>).
                </div>
                <div className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4 text-sm leading-6 text-[var(--portal-fg-muted)]">
                  Grants: authorization_code + refresh_token (refresh rotates). Scope <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">pivota.checkout</code>. Server metadata:{' '}
                  <a href={OAUTH_METADATA_URL} target="_blank" rel="noreferrer" className="font-medium text-[var(--portal-accent)] hover:text-[var(--portal-accent-strong)]">
                    oauth-authorization-server
                  </a>
                  .
                </div>
                <div className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4 text-sm leading-6 text-[var(--portal-fg-muted)]">
                  Own your users? Skip OAuth: send your own user token as <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">X-Agent-User-JWT</code> next to your API key. See “Bring your own users” below.
                </div>
              </div>
            </SurfaceCard>

            <SurfaceCard className="p-5">
              <SectionHeader
                title="Bring your own users (no Pivota sign-in)"
                description="For agents that already authenticate their own users. Register your token issuer once under Settings → Buyer identity; then every checkout call carries your API key plus a user token you sign."
              />
              <div className="mt-5 grid gap-4 xl:grid-cols-[1.2fr_0.8fr]">
                <CodePanel code={DOOR_EXAMPLES.federatedCall} language="curl" />
                <div className="space-y-3 text-sm leading-6 text-[var(--portal-fg-muted)]">
                  <p>
                    The token must carry <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">iss</code> (exactly as registered), <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">sub</code>, <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">aud</code> (the audience you registered under Settings → Buyer identity; it defaults to <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">{UCP_RESOURCE}</code>, and the same token is accepted on both MCP doors), <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">exp</code>, <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">iat</code>, and a <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">kid</code> in its header that is present in your JWKS.
                  </p>
                  <p>
                    <span className="font-semibold text-[var(--portal-fg)]">Session claim (required for checkout):</span> put a stable id for this checkout in <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">sid</code> (or <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">session_id</code> / <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">acp_session_id</code>; if more than one is present, <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">acp_session_id</code> wins) and keep it identical on create, update, get and complete. Without it the call is refused with USER_AUTH_REQUIRED. On this path the <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">Mcp-Session-Id</code> header is not read.
                  </p>
                  <p>
                    Send a client-generated <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">meta[&quot;idempotency-key&quot;]</code> (8+ characters) on every state-changing call. Include <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">email</code> + <code className="rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]">email_verified: true</code> to have the buyer email attested.
                  </p>
                </div>
              </div>
            </SurfaceCard>

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
              <SurfaceCard className="p-5">
                <SectionHeader title="Local MCP (stdio)" description="For desktop MCP clients that spawn a local process. Same key, same catalog, fewer tools than the hosted doors." />
                <div className="mt-5">
                  <CodePanel code={DOOR_EXAMPLES.localStdio} language="json" />
                </div>
                <div className="mt-4 rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">Published package</p>
                  <p className="mt-2 font-mono text-sm text-[var(--portal-fg)]">pivota-mcp-server</p>
                </div>
              </SurfaceCard>

              <SurfaceCard className="p-5">
                <SectionHeader title="Good to know" description="Behaviour you will see on the hosted doors." />
                <div className="mt-5 space-y-3">
                  {[
                    'Once authenticated, a tools/call answers HTTP 200 and tool errors ride inside the JSON-RPC result (isError + error.code). Read the body, not the status. An unauthenticated call is still a 401, and a door that is switched off answers 404.',
                    'Anonymous tools/list on both authenticated doors is 401 by design. Read capabilities from /.well-known/ucp, then authenticate.',
                    'Long searches stream a heartbeat. Keep client read timeouts at 30 seconds or more.',
                    "Buyer pages your tools return (checkout links, payment links, approval pages) can ask for a card, a 3-D Secure check or a passkey. In a mobile app, open them in an in-app browser tab (SFSafariViewController on iOS, Chrome Custom Tabs on Android) or the system browser, not an embedded WebView: an embedded WebView often can't run passkeys and may leave the buyer no way back.",
                    'Your REST control-plane key defaults to 100 requests per minute and 10,000 per day. Ask for a partner tier before launch traffic.',
                    'The store that sold the order handles returns and refunds. Pivota cannot request them. Once an order is placed, get_order says who to contact in after_sales, and names the store when it is known.',
                    'Treat API keys as server-only credentials. Keep webhook management, key rotation and order operations in this portal or your backend.',
                  ].map((item) => (
                    <div key={item} className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4 text-sm leading-6 text-[var(--portal-fg-muted)]">
                      {item}
                    </div>
                  ))}
                </div>
              </SurfaceCard>
            </div>
          </div>
        ) : null}

        {selectedTab === 'standards' ? (
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
            <SurfaceCard className="p-5">
              <SectionHeader
                title="Standards & protocols"
                description="Channel standards and protocol layers that relate to the developer platform without redefining the core API surface."
              />
              <div className="mt-5 space-y-4">
                {developerStandards.map((standard) => (
                  <div key={standard.id} className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-[var(--portal-fg)]">{standard.label}</p>
                      <StatusBadge tone={STANDARD_STATUS_TONES[standard.status]}>
                        {STANDARD_STATUS_LABELS[standard.status]}
                      </StatusBadge>
                      <StatusBadge tone="neutral">{STANDARD_KIND_LABELS[standard.kind]}</StatusBadge>
                      <StatusBadge tone="neutral">{STANDARD_AUDIENCE_LABELS[standard.audience]}</StatusBadge>
                    </div>
                    <p className="mt-2 text-sm leading-6 text-[var(--portal-fg-muted)]">{standard.summary}</p>
                    <div className="mt-4 grid gap-3 xl:grid-cols-3">
                      <div className="rounded-2xl border border-[var(--portal-border)] bg-white px-4 py-4">
                        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">Availability</p>
                        <p className="mt-2 text-sm leading-6 text-[var(--portal-fg-muted)]">{standard.availability}</p>
                      </div>
                      <div className="rounded-2xl border border-[var(--portal-border)] bg-white px-4 py-4">
                        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">What it is for</p>
                        <p className="mt-2 text-sm leading-6 text-[var(--portal-fg-muted)]">{standard.purpose}</p>
                      </div>
                      <div className="rounded-2xl border border-[var(--portal-border)] bg-white px-4 py-4">
                        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">Relation to APIs</p>
                        <p className="mt-2 text-sm leading-6 text-[var(--portal-fg-muted)]">{standard.relationToApi}</p>
                      </div>
                    </div>
                    {standard.docsHref ? (
                      <div className="mt-4">
                        <button
                          type="button"
                          onClick={() => handleTabChange('mcp')}
                          className="inline-flex items-center gap-2 rounded-xl bg-[var(--portal-accent)] px-3 py-2 text-sm font-medium text-white hover:bg-[var(--portal-accent-strong)]"
                        >
                          <Cable className="h-4 w-4" />
                          <span>Connect over UCP</span>
                        </button>
                      </div>
                    ) : null}
                    {standard.contactHref ? (
                      <div className="mt-4">
                        <a
                          href={standard.contactHref}
                          className="inline-flex items-center gap-2 rounded-xl border border-[var(--portal-border-strong)] bg-[var(--portal-surface)] px-3 py-2 text-sm font-medium text-[var(--portal-fg-muted)] hover:bg-[var(--portal-surface-muted)]"
                        >
                          <Globe2 className="h-4 w-4" />
                          <span>Contact Pivota</span>
                        </a>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </SurfaceCard>

            <div className="space-y-6">
              <SurfaceCard className="p-5">
                <SectionHeader
                  title="Default integration path"
                  description="Core APIs and webhooks remain the production contract even when higher-level standards or protocols are involved."
                />
                <div className="mt-5 space-y-4">
                  <div className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">Core contract</p>
                    <p className="mt-2 text-sm leading-6 text-[var(--portal-fg-muted)]">
                      Your API key is the one credential. Agents talk to the hosted UCP or MCP door; key management, webhooks, orders and analytics stay on the REST control plane in this portal.
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">UCP</p>
                    <p className="mt-2 text-sm leading-6 text-[var(--portal-fg-muted)]">
                      Live and self-serve. Discover the door at /.well-known/ucp, authenticate with your key for catalog reads, and use OAuth buyer identity for checkout. See{' '}
                      <Link href="/docs?tab=mcp" className="font-medium text-[var(--portal-accent)] hover:text-[var(--portal-accent-strong)]">
                        Agent doors
                      </Link>
                      .
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">ACP / AP2</p>
                    <p className="mt-2 text-sm leading-6 text-[var(--portal-fg-muted)]">
                      ACP and AP2 are protocol-layer capabilities. They exist in the platform, but they should not be interpreted as public, self-serve portal surfaces for general developers.
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">When to engage</p>
                    <p className="mt-2 text-sm leading-6 text-[var(--portal-fg-muted)]">
                      Start on the UCP or MCP door with your key and confirm tools/list, then add OAuth buyer identity when you are ready to check out. ACP and AP2 are introduced only when a partner program or technical review requires them.
                    </p>
                  </div>
                </div>
              </SurfaceCard>
            </div>
          </div>
        ) : null}

        {selectedTab === 'reference' ? (
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
            <SurfaceCard className="p-5">
              <SectionHeader title="Webhook event catalog" description="Core events prioritized for order flow and operational failure visibility." />
              <div className="mt-5 space-y-3">
                {[
                  'order.created',
                  'order.payment_attempted',
                  'order.payment_succeeded',
                  'order.payment_failed',
                  'order.completed',
                  'order.refunded',
                  'order.cancelled',
                  'api.rate_limited',
                  'api.request_failed',
                  'webhook.test',
                ].map((eventType) => (
                  <div key={eventType} className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-3">
                    <p className="font-mono text-sm text-[var(--portal-fg)]">{eventType}</p>
                  </div>
                ))}
              </div>
            </SurfaceCard>

            <SurfaceCard className="p-5">
              <SectionHeader
                title="Runtime-derived endpoint registry"
                description="Live endpoints derived from the current agent API surface."
                action={
                  <Link
                    href="/developers/openapi.json"
                    target="_blank"
                    className="inline-flex items-center gap-1 text-sm font-medium text-[var(--portal-accent)] hover:text-[var(--portal-accent-strong)]"
                  >
                    <span>Open OpenAPI</span>
                    <ExternalLink className="h-4 w-4" />
                  </Link>
                }
              />
              <div className="mt-5 space-y-3">
                {developerEndpoints.length === 0 ? (
                  <EmptyState
                    icon={<FileCode2 className="h-5 w-5" />}
                    title="Endpoint registry unavailable"
                    description="The runtime-derived endpoint summary could not be loaded."
                  />
                ) : (
                  developerEndpoints.slice(0, 16).map((endpoint: any) => (
                    <div
                      key={`${endpoint.method}-${endpoint.path}`}
                      className="grid gap-4 rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4 lg:grid-cols-[0.7fr_2fr]"
                    >
                      <div className="flex items-center gap-2">
                        <StatusBadge tone={endpoint.method === 'GET' ? 'success' : 'info'}>{endpoint.method}</StatusBadge>
                      </div>
                      <div className="min-w-0">
                        <p className="truncate font-mono text-sm text-[var(--portal-fg)]">{endpoint.path}</p>
                        <p className="mt-1 text-sm text-[var(--portal-fg-muted)]">{endpoint.desc || 'Agent endpoint'}</p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </SurfaceCard>
          </div>
        ) : null}
      </div>
    </div>
  );
}
