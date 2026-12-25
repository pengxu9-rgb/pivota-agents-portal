import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';

// Node needs the alias and the extension that Next resolves for us.
const hooks = registerHooks({
  resolve(name, context, next) {
    return next(name.startsWith('@/lib/') ? new URL(`../${name.slice(2)}.ts`, import.meta.url).href : name, context);
  },
});
const { buildLlmsText } = await import('../lib/llms-text.ts');
const { agentDoors, FIRST_CALL } = await import('../lib/agent-doors.ts');
const { EMPTY_REASONS, SEARCH_ANSWER_FIELDS, SEARCH_ANSWER_NOTES } = await import('../lib/search-answer.ts');
const g = await import('../lib/purchase-guide.ts');
hooks.deregister();
const text = buildLlmsText();

test('an agent gets every endpoint, the first call and the whole search answer without signing in', () => {
  for (const door of agentDoors) {
    assert.ok(text.includes(door.endpoint), door.id);
    for (const tool of door.tools) assert.ok(text.includes(tool), tool);
  }
  assert.ok(text.includes(FIRST_CALL));
  // The public door takes no key, so it must not talk about one.
  assert.doesNotMatch(text.split('### Public read door')[1].split('###')[0], /Your key/);
  for (const { name, meaning } of [...SEARCH_ANSWER_FIELDS, ...EMPTY_REASONS]) assert.ok(text.includes(name) && text.includes(meaning), name);
  for (const note of SEARCH_ANSWER_NOTES) assert.ok(text.includes(note.text), note.title);
  assert.deepEqual(EMPTY_REASONS.map(row => row.name), ['no_match', 'filtered_out', 'upstream_degraded']);
});

test('returns and refunds point to the store, and no refund tool is offered', () => {
  assert.doesNotMatch(text, /request_after_sales/);
  assert.match(text, /store that sold the order handles returns and refunds/);
});

test('the text is well formed: code marks and fences are closed, nothing is undefined', () => {
  assert.equal(text.split('```').length % 2, 1);
  for (const line of text.replace(/```[\s\S]*?```/g, '').split('\n')) assert.equal(line.split('`').length % 2, 1, line);
  assert.doesNotMatch(text, /undefined|\[object|null\b/);
});

test('it is safe to publish: no real key or card number', () => {
  assert.doesNotMatch(text, /ak_(live|test)_[0-9a-f]{8,}/);
  assert.doesNotMatch(text, /\b(?:\d[ -]?){15,16}\b/);
});

test('an agent can build the whole purchase from the text alone', () => {
  for (const step of g.PURCHASE_STEPS) assert.ok(text.includes(step.text), step.title);
  for (const row of [...g.FIELD_FORMATS, ...g.ORDER_STATES]) assert.ok(text.includes(row.meaning), row.name);
  for (const row of g.PURCHASE_ERRORS) assert.ok(text.includes(row.answer) && text.includes(row.action), row.situation);
  for (const line of [...g.TOKEN_RULES, ...g.PRODUCT_URL_RULES, ...g.SANDBOX_PURCHASE, ...g.ORDER_NOTES, ...g.OPEN_LINK_RULES]) assert.ok(text.includes(line), line);
  // The example an agent copies must itself follow the rules.
  const args = JSON.parse(g.PURCHASE_EXAMPLES.start.split('"arguments":')[1].replace(/}}'$/, ''));
  assert.match(args.shipping_address.phone, /^\+[1-9]\d{6,14}$/);
  assert.match(args.variant_id, /^[1-9]\d{0,19}$/);
  for (const field of ['idempotency_key', 'consent_version', 'customer_email', 'expected_unit_price_minor', 'expected_currency']) assert.ok(args[field], field);
  assert.ok(!('market_country' in args) && !('payment_preference' in args));
  for (const example of [g.PURCHASE_EXAMPLES.prepare, g.PURCHASE_EXAMPLES.start, g.PURCHASE_EXAMPLES.getOrder]) JSON.parse(example.split("--data '")[1].slice(0, -1));
  JSON.parse(g.PURCHASE_EXAMPLES.orderAnswer);
  JSON.parse(g.TOKEN_EXAMPLE);
});

test('the phone rule covers every country and never tells an agent to guess', () => {
  assert.match(text, /International format, for every country/);
  assert.match(text, /ask for it\. Do not guess it/);
  assert.doesNotMatch(text, /limited to US|US shipping addresses and USD/);
});

test('buyer pages: an in-app browser tab first, the default browser allowed, an iframe or WebView never', () => {
  assert.match(text, /Best in a mobile app: an in-app browser tab/);
  assert.match(text, /Also fine: the phone’s default browser/);
  for (const line of text.split('\n').filter((l) => /WebView|iframe/.test(l))) assert.match(line, /never/i, line);
  const docs = fs.readFileSync(new URL('../components/pages/DocsPage.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(docs, /SFSafariViewController|Custom Tabs|WebView/, 'the Docs page takes the rule from lib/purchase-guide.ts');
  assert.equal(docs.split('OPEN_LINK_SUMMARY').length - 1, 3, 'the import and both places that state the rule');
});

test('sandbox product URLs open by themselves, and the guide says how long to wait', () => {
  assert.match(text, /Product URLs open by themselves once your sandbox key is active and your sandbox buyer issuer is registered/);
  assert.match(text, /allow about 30 minutes/);
  assert.doesNotMatch(text, /not open to every sandbox agent/);
});

test('it promises no daily limit and no tax-free price', () => {
  assert.doesNotMatch(text, /limits at first|starter limit/i);
  assert.doesNotMatch(text, /price excludes tax/i);
  assert.match(text, /does not include shipping, and in some countries not tax/);
});

test('every link goes to our own hosts or to a placeholder', () => {
  const hosts = [...text.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)].map((m) => m[1].toLowerCase());
  assert.ok(hosts.length > 5);
  for (const host of hosts) assert.match(host, /(^|\.)(pivota\.cc|agenpaz\.com|example|example\.com)$/, host);
});

test('an agent learns which cards work before it shows a buy button, and what a failed card means', () => {
  const cards = g.PRODUCT_URL_RULES.find(line => line.startsWith('Cards:'));
  for (const name of ['Visa', 'Mastercard', 'American Express', 'passkey']) assert.ok(cards.includes(name), name);
  assert.match(cards, /do not send a payment method/);
  const notAdded = g.ORDER_NOTES.find(line => line.startsWith('If a card cannot be added'));
  // First another try in the same order; a new purchase only after it has ended.
  assert.match(notAdded, /try again on the AgenPaz page first.*do not start a second one.*ends as `failed`, nothing is charged\. Then start a new purchase/);
  assert.ok(text.includes(cards) && text.includes(notAdded));
});

test('a declined payment: on the approval page the order stays open, at the store it ends and the buyer can start a new one', () => {
  const [page, store] = ['If the card is declined on the approval page', 'If the store does not accept the payment'].map(start => g.ORDER_NOTES.find(line => line.startsWith(start)));
  assert.match(page, /the order stays open/);
  assert.match(page, /do not start a second one/);
  assert.match(store, /ends by itself as `failed`, with `checkout_payment_declined` in `detail\.last_error_code`/);
  assert.match(store, /needs a new key\. With the same card and the same amount, wait a few minutes first/);
  // An answer we could not read is not a decline: that one stays open while we check it with the store.
  assert.match(text, /If `reconciliation_required` is true or `retry_allowed` is false, we are checking the order with the store/);
  assert.ok(text.includes(page) && text.includes(store));
});
