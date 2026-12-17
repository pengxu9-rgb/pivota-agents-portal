import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';

// Node's TypeScript loader needs the extension Next normally resolves for us.
const hooks = registerHooks({
  resolve(name, context, next) {
    return next(name === './config' ? './config.ts' : name, context);
  },
});
const { fetchGoLive, GoLiveError, parseGoLive } = await import('../lib/go-live-api.ts');
hooks.deregister();

// Produced by the backend's own serializer (pivota-backend routes/agent_go_live.partner_view), not written by hand:
// the contract this client parses.
const backend = JSON.parse(readFileSync(new URL('./fixtures/go-live-backend.json', import.meta.url), 'utf8'));
const url = 'https://api.pivota.cc/agents/agent_portal_app_1/go-live';

function reply(t, payload, status = 200) {
  t.mock.method(globalThis, 'fetch', async (to, options) => {
    assert.equal(to, url);
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.method, undefined);
    return Response.json(payload, { status });
  });
}

test('every answer the backend produces parses, in the backend order', async t => {
  for (const name of ['not_checked', 'not_ready', 'live']) {
    const parsed = parseGoLive(backend[name]);
    assert.deepEqual(parsed.checks.map(c => c.name),
      ['agent_active_key', 'issuer_registered', 'sandbox_issuer', 'sandbox_purchase_completed']);
    assert.equal(parsed.next_check_within_minutes, 30);
  }
  assert.equal(parseGoLive(backend.not_checked).status, 'not_ready');
  assert.deepEqual(parseGoLive(backend.not_checked).checks.map(c => [c.passed, c.reason, c.fix]), [
    [false, 'not_checked_yet', 'api_keys'], [false, 'not_checked_yet', 'buyer_identity'],
    [false, 'not_checked_yet', 'sandbox'], [false, 'not_checked_yet', 'sandbox']]);
  const missing = parseGoLive(backend.not_ready).checks.filter(c => !c.passed);
  assert.deepEqual(missing.map(c => [c.name, c.reason]), [['sandbox_purchase_completed', 'no_completed_purchase']]);
  assert.equal(parseGoLive(backend.live).status, 'live');
  reply(t, backend.live);
  assert.equal((await fetchGoLive('agent_portal_app_1', 'fixture')).status, 'live');
});

test('a reply that is not the contract is refused, never shown', () => {
  const bad = [
    { ...backend.live, status: 'approved' },
    { ...backend.live, checks: backend.live.checks.slice(1) },
    { ...backend.live, checks: [...backend.live.checks].reverse() },
    { ...backend.live, checks: backend.live.checks.map((c, i) => i ? c : { ...c, passed: false }) },
    { ...backend.live, checks: backend.live.checks.map((c, i) => i ? c : { ...c, reason: '<b>raw text</b>', passed: false }) },
    { ...backend.live, checks: backend.live.checks.map((c, i) => i ? c : { ...c, fix: 'https://evil.example' }) },
    { ...backend.live, next_check_within_minutes: 0 },
    { ...backend.live, checked_at: 'yesterday' },
    null, [],
  ];
  for (const payload of bad) {
    assert.throws(() => parseGoLive(payload), e => e instanceof GoLiveError && e.code === 'bad_response');
  }
});

test('refusals map to codes, and a bad agent id or token never reaches the network', async t => {
  for (const [status, code] of [[401, 'log_in_again'], [403, 'not_owner'], [404, 'disabled'], [503, 'unavailable']]) {
    t.mock.restoreAll();
    reply(t, { detail: 'go_live_unavailable' }, status);
    await assert.rejects(fetchGoLive('agent_portal_app_1', 'fixture'), e => e.status === status && e.code === code);
  }
  t.mock.restoreAll();
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('must not be called'); });
  await assert.rejects(fetchGoLive('../agents', 'fixture'), e => e.code === 'log_in_again');
  await assert.rejects(fetchGoLive('agent_portal_app_1', ''), e => e.code === 'log_in_again');
});
