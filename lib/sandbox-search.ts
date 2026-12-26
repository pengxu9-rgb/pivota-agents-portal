// The portal's authenticated REST client must never send a login token to the sandbox.
const origin = 'https://sandbox.mcp.pivota.cc';
export const SANDBOX_MCP_RESOURCE = origin + '/mcp';
export const SANDBOX_EXAMPLES_URL = origin + '/sandbox/checkout-examples';
export const SANDBOX_SEARCH_QUERY = 'niacinamide serum';
const body = JSON.stringify({
  jsonrpc: '2.0',
  id: 1,
  method: 'tools/call',
  params: { name: 'search_catalog', arguments: { query: SANDBOX_SEARCH_QUERY, market: 'US' } },
});

// A static example is safe to copy even when the one-time key has been dismissed.
export const SANDBOX_SEARCH_CURL = `curl -sS ${SANDBOX_MCP_RESOURCE} \\
  -H "Content-Type: application/json" \\
  -H "X-Agent-API-Key: $SANDBOX_AGENT_KEY" \\
  --data '${body}'`;

export const SANDBOX_ITEM_CURL = `curl -fsS ${SANDBOX_EXAMPLES_URL} \\
  -H "X-Agent-API-Key: $SANDBOX_AGENT_KEY"`;

export function isSandboxKey(value: string): boolean {
  return typeof value === 'string' && /^ak_test_[0-9a-f]{64}$/.test(value);
}

// A cold catalog lookup can outlast the gateway's first response window. Retry only
// a timed-out read, never a refusal or an account change. Include the body in the timeout.
async function readSandbox(
  key: string, mode: 'search' | 'examples', signal?: AbortSignal, onRetry?: () => void,
) {
  if (!isSandboxKey(key)) throw new Error('Enter a complete sandbox key starting with ak_test_.');
  const search = mode === 'search';
  const url = search ? SANDBOX_MCP_RESOURCE : SANDBOX_EXAMPLES_URL;
  for (let attempt = 0; ; attempt++) {
    const timeout = AbortSignal.timeout(45_000);
    const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
    try {
      const headers: Record<string, string> = { 'X-Agent-API-Key': key };
      if (search) headers['Content-Type'] = 'application/json';
      const response = await fetch(url, {
        method: search ? 'POST' : 'GET',
        headers,
        body: search ? body : undefined,
        signal: requestSignal,
        credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer',
      });
      const data = response.status === 200 ? await response.json().catch(() => null) : null;
      requestSignal.throwIfAborted();
      return { response, data };
    } catch {
      if (signal?.aborted) throw new Error('The request was cancelled.');
      if (timeout.aborted && attempt === 0) {
        onRetry?.();
        continue;
      }
      if (timeout.aborted) throw new Error('The sandbox timed out twice. Wait a moment and try again.');
      if (!search) throw new Error('Could not reach the test item service. You can still search the catalog.');
      throw new Error('Could not reach the sandbox from this browser. Try the curl command in your terminal.');
    }
  }
}

export async function searchSandbox(
  key: string, signal?: AbortSignal, onRetry?: () => void,
): Promise<{ count: number; firstTitle: string }> {
  const { response, data: rpc } = await readSandbox(key, 'search', signal, onRetry);
  if (response.status === 401 || response.status === 403) {
    throw new Error('The sandbox refused this key. Check that it is active and try again.');
  }
  if (response.status === 429) throw new Error('Too many searches. Wait a minute and try again.');
  if (response.status !== 200) throw new Error('The sandbox is unavailable. Try again later.');

  // The native MCP endpoint wraps JSON in a text block. Even tool errors can carry the sandbox marker.
  // Ignore upstream error messages and parsing exceptions, which could include request details.
  const result = rpc?.result;
  if (rpc?.jsonrpc !== '2.0' || rpc.id !== 1 || rpc.error || result?.isError || result?._meta?.sandbox !== true) {
    throw new Error('Could not verify a successful sandbox response. Check your key and try again.');
  }
  let payload;
  try {
    payload = result.structuredContent ?? JSON.parse(result.content[0].text);
  } catch {
    throw new Error('Could not read the sandbox search results. Try again.');
  }
  const products = payload?.products;
  if (payload?.error || payload?.sandbox === false || !Array.isArray(products) || !products.length) {
    throw new Error('The sandbox returned no products. Try again later.');
  }
  const title = products[0]?.title;
  if (typeof title !== 'string' || !title.trim() || /ak_(?:test_|live_)?[0-9a-f]{64}/i.test(title)) {
    throw new Error('Could not verify a product in the sandbox results.');
  }
  return { count: products.length, firstTitle: title.trim().slice(0, 180) };
}

type CheckoutItem = {
  merchant_id: string; product_id: string; variant_id: string;
  quantity: 1; expected_unit_price_minor: number; expected_currency: 'USD';
};

export type CheckoutExample = { title: string; variant: string; item: CheckoutItem };

function safeText(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 200 &&
    !/ak_(?:test_|live_)?[a-f0-9]{64}|https?:|[\u0000-\u001f]/i.test(value);
}

// Show only the fields that a developer can copy to start_purchase. Never display
// an upstream refusal, a referral URL or untrusted fields from an example response.
export async function checkoutExample(
  key: string, signal?: AbortSignal, onRetry?: () => void,
): Promise<CheckoutExample | null> {
  const { response, data } = await readSandbox(key, 'examples', signal, onRetry);
  if (response.status === 401 || response.status === 403) throw new Error('Check your test key and try again.');
  if (response.status === 429) throw new Error('Too many requests. Wait a minute and try again.');
  if (response.status !== 200 || data?.sandbox !== true || !Array.isArray(data.examples) || data.error) {
    throw new Error('Test items are unavailable. You can still search for products.');
  }
  if (data.examples.length === 0 && data.reason === 'no_verified_examples') return null;
  const row = data.examples[0];
  const validId = (v: unknown) => safeText(v) && /^[a-z0-9_.:-]+$/i.test(v);
  if (!row || !validId(row.merchant_id) || row.merchant_id === 'external_seed' || !validId(row.product_id) ||
    !safeText(row.variant_id) || !/^\d+$/.test(row.variant_id) || row.quantity !== 1 ||
    row.expected_currency !== 'USD' || !Number.isSafeInteger(row.expected_unit_price_minor) ||
    row.expected_unit_price_minor <= 0) {
    throw new Error('We could not verify a test item. Try finding one again later.');
  }
  return {
    title: safeText(row.title) && row.title.trim() || 'Sandbox item',
    variant: safeText(row.variant_title) && row.variant_title.trim() || row.variant_id,
    item: {
      merchant_id: row.merchant_id, product_id: row.product_id, variant_id: row.variant_id,
      quantity: 1, expected_unit_price_minor: row.expected_unit_price_minor, expected_currency: 'USD',
    },
  };
}
