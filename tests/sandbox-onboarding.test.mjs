import assert from 'node:assert/strict';
import test from 'node:test';
import { checkoutExample, searchSandbox, SANDBOX_ITEM_CURL } from '../lib/sandbox-search.ts';
import { sandboxDestination, sandboxSignIn } from '../lib/sandbox-entry.ts';

const key = 'ak_test_' + 'a'.repeat(64);
const item = {
  merchant_id: 'merchant_example', product_id: 'product_1', variant_id: '12345678901234567890',
  expected_unit_price_minor: 1199, expected_currency: 'USD', quantity: 1,
};
const success = { sandbox: true, examples: [{ ...item, title: 'Sample', variant_title: 'Blue', url: 'https://example.org' }] };

test('login and signup only preserve explicit portal destinations', () => {
  for (const hash of ['', '#test-card', '#go-live']) {
    assert.equal(sandboxDestination(sandboxSignIn(hash).split('?')[1]), '/sandbox' + hash);
  }
  assert.equal(sandboxDestination('next=sandbox-docs'), '/docs?tab=sandbox');
  for (const query of ['next=//example.org', 'next=sandbox&next=sandbox', 'next=sandbox&key=x', 'toString', 'next=%2Fdocs']) {
    assert.equal(sandboxDestination(query), null);
  }
});

test('test items expose only a verified sandbox variant and the buyer-independent purchase fields', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json(success));
  await assert.rejects(checkoutExample(key.replace('test_', 'live_')), /complete sandbox key/);
  assert.deepEqual(await checkoutExample(key), { title: 'Sample', variant: 'Blue', item });
  assert.equal(request.mock.callCount(), 1);
  const [url, config] = request.mock.calls[0].arguments;
  assert.equal(url, 'https://sandbox.mcp.pivota.cc/sandbox/checkout-examples');
  assert.ok(SANDBOX_ITEM_CURL.includes(url));
  assert.ok(SANDBOX_ITEM_CURL.includes('$SANDBOX_AGENT_KEY'));
  assert.equal(config.method, 'GET');
  assert.equal(config.body, undefined);
  assert.equal(config.cache, 'no-store');
  assert.equal(config.referrerPolicy, 'no-referrer');
  assert.equal(config.credentials, 'omit');
  assert.equal(config.redirect, 'error');
  assert.deepEqual(config.headers, { 'X-Agent-API-Key': key });
});

test('handle no verified test items separately and fail closed on unsafe or ambiguous responses', async t => {
  let response = Response.json({ sandbox: true, examples: [], reason: 'no_verified_examples' });
  const request = t.mock.method(globalThis, 'fetch', async () => response);
  assert.equal(await checkoutExample(key), null);
  response = Response.json({ sandbox: true, examples: [{ ...item, title: key, variant_title: 'https://example.org' }] });
  assert.deepEqual(await checkoutExample(key), { item, title: 'Sandbox item', variant: item.variant_id });
  const invalid = [
    Response.json(success, { status: 201 }), Response.json(success, { status: 429 }),
    Response.json({ ...success, sandbox: false }), Response.json({ ...success, error: key }),
    Response.json({ sandbox: true, examples: [] }),
    ...[
      { merchant_id: 'external_seed' }, { merchant_id: key }, { product_id: 'https://example.org' },
      { variant_id: 123 }, { variant_id: 'abc' }, { quantity: 2 }, { expected_currency: 'EUR' },
      { expected_unit_price_minor: 19.99 }, { expected_unit_price_minor: -1 },
    ].map(patch => Response.json({ sandbox: true, examples: [{ ...item, ...patch }] })),
  ];
  for (response of invalid) await assert.rejects(checkoutExample(key), e => !e.message.includes(key));
  assert.equal(request.mock.callCount(), invalid.length + 2);
});

test('an unavailable item service leaves catalog search usable and distinct from an empty list', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('Failed to fetch'); });
  await assert.rejects(checkoutExample(key), /test item service.*search the catalog/);
  request.mock.mockImplementation(async () => new Response(null, { status: 404 }));
  await assert.rejects(checkoutExample(key), /Test items are unavailable/);
  request.mock.mockImplementation(async () => Response.json({
    jsonrpc: '2.0', id: 1, result: { _meta: { sandbox: true }, structuredContent: { products: [{ title: 'Serum' }] } },
  }));
  assert.deepEqual(await searchSandbox(key), { count: 1, firstTitle: 'Serum' });
  assert.equal(request.mock.callCount(), 3);
});

test('retry one timed-out read only, never after cancellation or a refusal', async t => {
  const timeouts = [];
  t.mock.method(AbortSignal, 'timeout', () => {
    const timeout = new AbortController();
    timeouts.push(timeout);
    return timeout.signal;
  });
  let retries = 0;
  const retry = () => retries++;
  const request = t.mock.method(globalThis, 'fetch', async () => {
    if (timeouts.length !== 2) timeouts.at(-1).abort();
    return Response.json(success);
  });
  assert.deepEqual((await checkoutExample(key, undefined, retry)).item, item);
  assert.equal(retries, 1);
  await assert.rejects(searchSandbox(key, undefined, retry), /timed out twice/);
  assert.equal(retries, 2);
  await assert.rejects(checkoutExample(key, AbortSignal.abort(), retry), /cancelled/);
  assert.equal(retries, 2);
  request.mock.mockImplementation(async () => Response.json({ error: key }, { status: 401 }));
  await assert.rejects(searchSandbox(key, undefined, retry), /refused this key/);
  assert.equal(request.mock.callCount(), 6);
});
