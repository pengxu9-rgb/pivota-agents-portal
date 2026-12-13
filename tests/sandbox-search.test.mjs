import assert from 'node:assert/strict';
import test from 'node:test';
import { SANDBOX_SEARCH_CURL, searchSandbox } from '../lib/sandbox-search.ts';

const testKey = 'ak_test_' + 'a'.repeat(64);
const endpoint = 'https://sandbox.mcp.pivota.cc/mcp';
const payload = { products: [{ title: 'Serum' }, { title: 'Moisturizer' }], total: 30, sandbox: true };
const result = { _meta: { sandbox: true }, content: [{ type: 'text', text: JSON.stringify(payload) }] };
const rpc = { jsonrpc: '2.0', id: 1, result };

test('only the sandbox receives the test key and the curl example uses a placeholder', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json(rpc));
  assert.deepEqual(await searchSandbox(testKey), { count: 2, firstTitle: 'Serum' });
  assert.equal(request.mock.callCount(), 1);
  const [url, init] = request.mock.calls[0].arguments;
  assert.equal(url, endpoint);
  assert.equal(init.method, 'POST');
  assert.equal(init.credentials, 'omit');
  assert.equal(init.redirect, 'error');
  assert.equal(init.cache, 'no-store');
  assert.equal(init.referrerPolicy, 'no-referrer');
  assert.deepEqual(init.headers, { 'Content-Type': 'application/json', 'X-Agent-API-Key': testKey });
  assert.deepEqual(JSON.parse(init.body), {
    jsonrpc: '2.0', id: 1, method: 'tools/call',
    params: { name: 'search_catalog', arguments: { query: 'niacinamide serum', market: 'US' } },
  });
  assert.ok(SANDBOX_SEARCH_CURL.includes(endpoint));
  assert.ok(SANDBOX_SEARCH_CURL.includes('X-Agent-API-Key: $SANDBOX_AGENT_KEY'));
  assert.ok(SANDBOX_SEARCH_CURL.includes(init.body));
  assert.ok(!SANDBOX_SEARCH_CURL.includes(testKey));
});

test('live, partial, and malformed keys never leave the browser', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json(rpc));
  for (const key of [testKey.replace('test', 'live'), testKey.slice(1), testKey.slice(0, -1),
    testKey.toUpperCase(), testKey + '\n', testKey + '0', 'ak_test_' + 'z'.repeat(64), '']) {
    await assert.rejects(searchSandbox(key), /complete sandbox key/);
  }
  assert.equal(request.mock.callCount(), 0);
});

test('rejects HTTP and RPC errors, unmarked responses, and invalid products without leaking response data', async t => {
  const responses = [
    ...[401, 403, 429, 503].map(status => new Response(testKey, { status })),
    new Response(testKey),
    Response.json({ ...rpc, id: 2 }),
    Response.json({ ...rpc, error: { message: testKey } }),
    ...[
      { ...result, _meta: undefined },
      { ...result, _meta: { sandbox: 'true' } },
      { ...result, isError: true },
      { ...result, content: [{ type: 'text', text: testKey }] },
      { ...result, structuredContent: { ...payload, sandbox: false } },
      { ...result, structuredContent: { ...payload, error: testKey } },
      { ...result, structuredContent: { products: [] } },
      { ...result, structuredContent: { products: [null] } },
      { ...result, structuredContent: { products: [{ title: testKey }] } },
    ].map(result => Response.json({ ...rpc, result })),
  ];
  let current;
  t.mock.method(globalThis, 'fetch', async () => current);
  for (current of responses) {
    await assert.rejects(searchSandbox(testKey), e => !e.message.includes(testKey));
  }
});

test('abort signals reach the request and network errors have fixed safe copy', async t => {
  const controller = new AbortController();
  const request = t.mock.method(globalThis, 'fetch', async () => { throw new Error(testKey); });
  await assert.rejects(searchSandbox(testKey, controller.signal), e =>
    e.message.includes('curl') && !e.message.includes(testKey));
  controller.abort();
  assert.equal(request.mock.calls[0].arguments[1].signal.aborted, true);
});
