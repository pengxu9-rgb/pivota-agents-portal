import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';

// Node's TypeScript loader needs the extension Next normally resolves for us.
const hooks = registerHooks({
  resolve(name, context, next) {
    return next(name.startsWith('./') && !/\.[a-z]+$/.test(name) ? `${name}.ts` : name, context);
  },
});
const {
  acceptPartnerTerms, fetchGoLive, fetchPartnerTerms, fetchPublishedTerms, GoLiveError, parseGoLive, parsePartnerTerms,
} = await import('../lib/go-live-api.ts');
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

const ANSWERS = ['not_checked', 'not_ready', 'terms_missing', 'live', 'live_caps_off', 'live_caps_lifted', 'paused', 'owner_left'];

test('every answer the backend produces parses, in the backend order', async t => {
  assert.deepEqual(Object.keys(backend).filter(k => !k.startsWith('_')), ANSWERS);
  for (const name of ANSWERS) {
    const parsed = parseGoLive(backend[name]);
    assert.deepEqual(parsed.checks.map(c => c.name),
      ['agent_active_key', 'issuer_registered', 'sandbox_issuer', 'sandbox_purchase_completed', 'owner_terms_accepted']);
    assert.equal(parsed.next_check_within_minutes, 30);
  }
  assert.equal(parseGoLive(backend.not_checked).status, 'not_ready');
  assert.deepEqual(parseGoLive(backend.not_checked).checks.map(c => [c.passed, c.reason, c.fix]), [
    [false, 'not_checked_yet', 'api_keys'], [false, 'not_checked_yet', 'buyer_identity'],
    [false, 'not_checked_yet', 'sandbox'], [false, 'not_checked_yet', 'sandbox'],
    [false, 'not_checked_yet', 'partner_terms']]);
  const missing = parseGoLive(backend.not_ready).checks.filter(c => !c.passed);
  assert.deepEqual(missing.map(c => [c.name, c.reason]), [
    ['sandbox_purchase_completed', 'no_completed_purchase'], ['owner_terms_accepted', 'terms_placeholder']]);
  const terms = parseGoLive(backend.terms_missing);
  assert.equal(terms.status, 'not_ready', 'every other check passing is not live without the terms record');
  assert.deepEqual(terms.checks.filter(c => !c.passed).map(c => [c.reason, c.fix]), [['terms_not_accepted', 'partner_terms']]);
  const live = parseGoLive(backend.live);
  assert.equal(live.status, 'live');
  assert.deepEqual(live.starter_limits, {
    orders_per_day: 10, lift_after_clean_orders: 20,
    spend_per_day_minor: { USD: 50000, CAD: 70000, SGD: 70000, AUD: 75000 },
  });
  assert.equal(parseGoLive(backend.live_caps_lifted).starter_limits, null);
  // AGENT_STARTER_CAPS_ENABLED off (the default, Peng 12-17): live, and no limit is shown because none is enforced.
  assert.equal(parseGoLive(backend.live_caps_off).status, 'live');
  assert.equal(parseGoLive(backend.live_caps_off).starter_limits, null);
  assert.equal(parseGoLive(backend.paused).status, 'paused');
  assert.equal(parseGoLive(backend.paused).starter_limits, null);
  assert.equal(parseGoLive(backend.not_checked).starter_limits, null);
  reply(t, backend.live);
  assert.equal((await fetchGoLive('agent_portal_app_1', 'fixture')).status, 'live');
});

test('only the two unchecked sandbox steps can be waived together, independently of live status', () => {
  const payload = structuredClone(backend.terms_missing);
  const waive = c => ({ ...c, waived: true, passed: false, reason: 'not_checked_yet', checked_at: null });
  payload.checks = payload.checks.map(c => c.fix === 'sandbox' ? waive(c) : c);
  const result = parseGoLive(payload);
  assert.equal(result.status, 'not_ready');
  assert.deepEqual(result.checks.filter(c => c.waived).map(c => c.name), ['sandbox_issuer', 'sandbox_purchase_completed']);
  assert.deepEqual(result.checks.filter(c => !c.passed && !c.waived).map(c => c.name), ['owner_terms_accepted']);
  assert.equal(parseGoLive({ ...payload, status: 'live', checks: [...payload.checks.slice(0, 4), backend.live.checks[4]] }).status, 'live');
  for (const [index, change] of [
    [0, waive], [1, waive], [4, waive], [2, c => ({ ...c, waived: undefined })],
    [2, c => ({ ...c, waived: 'true' })], [3, c => ({ ...c, passed: true, reason: 'ok' })],
    [3, c => ({ ...c, reason: 'sandbox_unavailable' })], [2, c => ({ ...c, checked_at: backend.live.checked_at })],
  ]) {
    const bad = structuredClone(payload);
    bad.checks[index] = change(bad.checks[index]);
    assert.throws(() => parseGoLive(bad), e => e.code === 'bad_response');
  }
});

test('every reason code the backend can record parses (its own list, migration 333)', () => {
  assert.ok(backend._reasons.includes('no_owner'));
  const owner_left = parseGoLive(backend.owner_left);
  assert.equal(owner_left.status, 'not_ready');
  assert.deepEqual(owner_left.checks.filter(c => !c.passed).map(c => [c.name, c.reason, c.fix]),
    [['owner_terms_accepted', 'no_owner', 'partner_terms']]);
  for (const reason of backend._reasons) {
    const one = structuredClone(backend.owner_left);
    one.checks[4].reason = reason;
    one.checks[4].passed = reason === 'ok';
    assert.equal(parseGoLive(one).checks[4].reason, reason, reason);
  }
});

test('a reply that is not the contract is refused, never shown', () => {
  const bad = [
    { ...backend.live, status: 'approved' },
    { ...backend.live, status: 'in_review' },
    { ...backend.paused, starter_limits: backend.live.starter_limits },
    { ...backend.live, starter_limits: undefined },
    { ...backend.live, starter_limits: { ...backend.live.starter_limits, orders_per_day: 0 } },
    { ...backend.live, starter_limits: { ...backend.live.starter_limits, spend_per_day_minor: {} } },
    { ...backend.live, starter_limits: { ...backend.live.starter_limits, spend_per_day_minor: { usd: 1 } } },
    { ...backend.live, starter_limits: { ...backend.live.starter_limits, spend_per_day_minor: { USD: '5' } } },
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

test('the partner terms the backend produces parse, and accepting sends back exactly what was shown', async t => {
  const answers = backend._terms;
  for (const name of ['placeholder', 'placeholder_accepted', 'real_not_accepted', 'staff_view_of_it', 'real_accepted']) {
    const parsed = parsePartnerTerms(answers[name]);
    assert.equal(parsed.text, answers[name].text);
  }
  assert.equal(parsePartnerTerms(answers.placeholder).placeholder, true);
  assert.equal(parsePartnerTerms(answers.real_not_accepted).placeholder, false);
  assert.equal(parsePartnerTerms(answers.staff_view_of_it).can_accept, false);
  const termsUrl = `${url}/terms`;
  t.mock.method(globalThis, 'fetch', async (to, options) => {
    assert.equal(to, termsUrl);
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    assert.equal(options.redirect, 'error');
    if (options.method === undefined) return Response.json(answers.placeholder);
    assert.equal(options.method, 'POST');
    assert.equal(options.headers['Content-Type'], 'application/json');
    assert.deepEqual(JSON.parse(options.body), {
      terms_version: answers.placeholder.terms_version, text_sha256: answers.placeholder.text_sha256,
      business_legal_name: 'Example Partner Ltd', authorized: true,
    });
    return Response.json(answers.placeholder_accepted);
  });
  const shown = await fetchPartnerTerms('agent_portal_app_1', 'fixture');
  const accepted = await acceptPartnerTerms('agent_portal_app_1', 'fixture', shown, '  Example Partner Ltd ');
  assert.equal(accepted.accepted_at, answers.placeholder_accepted.accepted_at);
  assert.equal(accepted.business_legal_name, 'Example Partner Ltd');
  // No name (or one the backend would refuse): nothing is sent.
  for (const name of ['', '   ', 'x'.repeat(201), 'Example\u202ePartner']) {
    await assert.rejects(acceptPartnerTerms('agent_portal_app_1', 'fixture', shown, name),
      e => e.code === 'invalid_acceptance');
  }
});

test('the real 2026-12-17 acceptance the backend recorded carries the name, and its refusals map to a code', async t => {
  const answers = backend._terms;
  const real = parsePartnerTerms(answers.real_accepted);
  assert.equal(real.terms_version, '2026-12-17');
  assert.equal(real.business_legal_name, 'Example Partner Ltd');
  assert.equal(real.placeholder, false);
  assert.equal(parsePartnerTerms(answers.real_not_accepted).business_legal_name, null);
  for (const refusal of Object.values(answers.refusals)) {
    t.mock.restoreAll();
    t.mock.method(globalThis, 'fetch', async () => Response.json(refusal.body, { status: refusal.status }));
    await assert.rejects(acceptPartnerTerms('agent_portal_app_1', 'fixture', real, 'Example Partner Ltd'),
      e => e.status === 422 && e.code === 'invalid_acceptance');
  }
});

test('the public copy needs no login and is shown only when its text hashes to the stated sha256', async t => {
  const { public_copy: copy, public_copy_unknown: unknown } = backend._terms;
  assert.equal(copy.version, '2026-12-17');
  assert.equal(copy.sha256, 'b9490827754f12355f9b32704e999ab6931acaeb192eaf3381bb19902c442a9b');
  t.mock.method(globalThis, 'fetch', async (to, options) => {
    assert.equal(to, 'https://api.pivota.cc/partner-terms/2026-12-17');
    assert.equal(options.headers, undefined, 'no Authorization: a public page');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    return Response.json(copy);
  });
  assert.deepEqual(await fetchPublishedTerms('2026-12-17'), copy);
  for (const tampered of [{ ...copy, text: copy.text + ' ' }, { ...copy, sha256: 'a'.repeat(64) },
    { ...copy, version: '2026-12-18' }, { ...copy, text: '' }, null]) {
    t.mock.restoreAll();
    t.mock.method(globalThis, 'fetch', async () => Response.json(tampered));
    await assert.rejects(fetchPublishedTerms('2026-12-17'), e => e.code === 'bad_response');
  }
  t.mock.restoreAll();
  t.mock.method(globalThis, 'fetch', async () => Response.json(unknown.body, { status: unknown.status }));
  await assert.rejects(fetchPublishedTerms('2026-12-17'), e => e.code === 'not_found');
  t.mock.restoreAll();
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('must not be called'); });
  for (const version of ['placeholder-2026-12-17', '../agents', '']) {
    await assert.rejects(fetchPublishedTerms(version), e => e.code === 'not_found');
  }
});

test('terms that changed meanwhile, or a reply off the contract, are refused', async t => {
  const answers = backend._terms;
  t.mock.method(globalThis, 'fetch', async () => Response.json({ detail: 'terms_changed' }, { status: 409 }));
  await assert.rejects(acceptPartnerTerms('agent_portal_app_1', 'fixture', parsePartnerTerms(answers.placeholder),
    'Example Partner Ltd'), e => e.code === 'terms_changed');
  const good = answers.placeholder;
  for (const payload of [
    { ...good, text_sha256: 'abc' }, { ...good, text: '' }, { ...good, terms_version: '<script>' },
    { ...good, placeholder: 'yes' }, { ...good, accepted_at: 'later' }, { ...good, can_accept: undefined }, null,
    { ...good, business_legal_name: undefined }, { ...good, business_legal_name: 'Example Partner Ltd' },
    { ...answers.placeholder_accepted, business_legal_name: null }, { ...good, business_legal_name: 'x'.repeat(201) },
  ]) {
    assert.throws(() => parsePartnerTerms(payload), e => e instanceof GoLiveError && e.code === 'bad_response');
  }
});
