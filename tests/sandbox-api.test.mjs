import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

// Node's TypeScript loader needs the extension Next normally resolves for us.
const hooks = registerHooks({
  resolve(name, context, next) {
    return next(name === './config' ? './config.ts' : name, context);
  },
});
const { createSandboxApi, SandboxError } = await import('../lib/sandbox-api.ts');
hooks.deregister();

const root = 'https://api.pivota.cc/agents/me/sandbox/agent_portal_app_1';
const sandbox_agent_id = 'agent_00000000000000a1';
const key = 'ak_test_' + 'cd'.repeat(32);
const created = { result: 'created', sandbox_agent_id, key_id: 1, key, prefix: key.slice(0, 10) };

function fixture(t, replies) {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const [method, path, payload, expectedBody, status = 200] = replies.shift();
    assert.equal(url, root + path);
    assert.equal(options.method, method);
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.cache, 'no-store');
    assert.deepEqual(options.body && JSON.parse(options.body), expectedBody);
    return Response.json(payload, { status });
  });
  t.after(() => assert.equal(replies.length, 0));
  return createSandboxApi('agent_portal_app_1', 'fixture');
}

test('first setup returns a test key once, re-entry and repeat handles have no secret', async t => {
  const before = { set_up: false, sandbox_agent_id: null };
  const after = { set_up: true, sandbox_agent_id };
  const existing = { result: 'already_set_up', sandbox_agent_id, key_id: null, prefix: null, key: null };
  const repeated = { ...existing, result: 'already_done', key_id: 1 };
  const api = fixture(t, [
    ['GET', '', before], ['POST', '/setup', created], ['GET', '', after],
    ['POST', '/setup', existing], ['POST', '/keys', repeated, { idempotency_key: 'key:12345678' }],
  ]);
  assert.deepEqual(await api.getSetup(), before);
  assert.deepEqual(await api.setup(), created);
  assert.deepEqual(await api.getSetup(), after);
  assert.deepEqual(await api.setup(), existing);
  assert.deepEqual(await api.createKey('key:12345678'), repeated);
});

test('key management uses a per-click idempotency key and exposes only metadata in the list', async t => {
  const row = { key_id: 1, prefix: created.prefix, status: 'active', created_at: '2026-12-11T00:00:00Z', last_used: null };
  const revoked = { result: 'revoked', key_id: 1 };
  const uuid = '4504b395-03bc-46d4-91f3-a67b47b9d7aa';
  t.mock.method(crypto, 'randomUUID', () => uuid);
  const api = fixture(t, [
    ['POST', '/keys', created, { idempotency_key: uuid }],
    ['GET', '/keys', { max_active_keys: 2, keys: [{ ...row, key }] }],
    ['DELETE', '/keys/1', revoked],
  ]);
  assert.deepEqual(await api.createKey(), created);
  assert.deepEqual(await api.listKeys(), { max_active_keys: 2, keys: [row] });
  assert.deepEqual(await api.revokeKey(1), revoked);
});

test('issuer registration and purchase readiness are separate signals', async t => {
  const issuer = { issuer: 'https://id.example', jwks_uri: 'https://id.example/jwks', audience: 'app', algs: ['ES256'] };
  const registered = { result: 'registered', issuer_id: 7 };
  const readiness = { issuer_registered: true, test_purchase_completed: false };
  const api = fixture(t, [
    ['PUT', '/issuers', registered, issuer], ['GET', '/readiness', readiness],
    ['DELETE', '/issuers/7', { result: 'removed' }],
  ]);
  assert.deepEqual(await api.putIssuer(issuer), registered);
  assert.deepEqual(await api.readiness(), readiness);
  assert.deepEqual(await api.deleteIssuer(7), { result: 'removed', issuer_id: 7 });
});

test('disabled routes, typed errors and invalid results never surface raw secrets', async t => {
  const api = fixture(t, [
    ['GET', '', { detail: 'Not Found' }, undefined, 404],
    ['GET', '/keys', { detail: { error: 'not_set_up' } }, undefined, 404],
    ['POST', '/setup', { detail: { error: key } }, undefined, 500],
    ['POST', '/setup', { ...created, key: key.replace('test', 'live') }],
    ['POST', '/setup', { ...created, result: 'already_done' }],
    ['GET', '/readiness', { issuer_registered: 'false', test_purchase_completed: false }],
  ]);
  await assert.rejects(api.getSetup(), { status: 404, code: 'disabled' });
  await assert.rejects(api.listKeys(), { status: 404, code: 'not_set_up' });
  await assert.rejects(api.setup(), { status: 500, message: 'sandbox_error' });
  await assert.rejects(api.setup(), { code: 'bad_response' });
  await assert.rejects(api.setup(), { code: 'bad_response' });
  await assert.rejects(api.readiness(), { code: 'bad_response' });
});

test('invalid paths stay local and transport failures are sanitized without retry', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error(key); });
  await assert.rejects(createSandboxApi('..', 'fixture').setup(), { status: 401 });
  const api = createSandboxApi('agent_portal_app_1', 'fixture');
  await assert.rejects(api.revokeKey(-1), { status: 422 });
  await assert.rejects(api.deleteIssuer(Number.MAX_SAFE_INTEGER + 1), { status: 422 });
  await assert.rejects(api.setup(), e => e instanceof SandboxError && e.message === 'sandbox_unavailable');
  assert.equal(fetch.mock.callCount(), 1);
});
