// The portal's authenticated REST client must never send a login token to the sandbox.
const endpoint = 'https://sandbox.mcp.pivota.cc/mcp';
export const SANDBOX_SEARCH_QUERY = 'niacinamide serum';
const body = JSON.stringify({
  jsonrpc: '2.0',
  id: 1,
  method: 'tools/call',
  params: { name: 'search_catalog', arguments: { query: SANDBOX_SEARCH_QUERY, market: 'US' } },
});

// A static example is safe to copy even when the one-time key has been dismissed.
export const SANDBOX_SEARCH_CURL = `curl -sS ${endpoint} \\
  -H "Content-Type: application/json" \\
  -H "X-Agent-API-Key: $SANDBOX_AGENT_KEY" \\
  --data '${body}'`;

export function isSandboxKey(value: string): boolean {
  return typeof value === 'string' && /^ak_test_[0-9a-f]{64}$/.test(value);
}

export async function searchSandbox(
  key: string,
  signal?: AbortSignal,
): Promise<{ count: number; firstTitle: string }> {
  if (!isSandboxKey(key)) throw new Error('Enter a complete sandbox key starting with ak_test_.');

  let response: Response;
  try {
    const timeout = AbortSignal.timeout(30_000);
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Agent-API-Key': key },
      body,
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    });
  } catch {
    throw new Error('Could not reach the sandbox from this browser. Try the curl command in your terminal.');
  }

  if (response.status === 401 || response.status === 403) {
    throw new Error('The sandbox refused this key. Check that it is active and try again.');
  }
  if (response.status === 429) throw new Error('Too many searches. Wait a minute and try again.');
  if (!response.ok) throw new Error('The sandbox is unavailable. Try again later.');

  // The native MCP endpoint wraps JSON in a text block. Even tool errors can carry the sandbox marker.
  // Ignore upstream error messages and parsing exceptions, which could include request details.
  const rpc = await response.json().catch(() => null);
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
