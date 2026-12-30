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
const { agentDoors, FIRST_CALL, NATIVE_MCP_RESOURCE, PUBLIC_MCP_RESOURCE, PUBLIC_READ_TOOLS, UCP_AUTH, UCP_RESOURCE } = await import('../lib/agent-doors.ts');
const {
  EMPTY_REASONS, OFFERS_ANSWER_FIELDS, OFFERS_EXAMPLE_CURL, OFFERS_INPUT_FIELDS, OFFERS_NOTES, OFFERS_SIGNAL_FIELDS, OFFERS_WHERE,
  SEARCH_ANSWER_FIELDS, SEARCH_ANSWER_NOTES,
} = await import('../lib/search-answer.ts');
const g = await import('../lib/purchase-guide.ts');
const guide = await import('../lib/agent-guide.ts');
const { GET } = await import('../app/agents.md/route.ts');
const { default: sitemap } = await import('../app/sitemap.ts');
const { default: robots } = await import('../app/robots.ts');
const { GO_LIVE_ENABLED, SANDBOX_ENABLED } = await import('../lib/features.ts');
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

test('the public UCP storefront examples keep bearer and signed buyer sessions separate', () => {
  const identity = text.split('## Buyer identity')[1].split('## Buy with AgenPaz')[0];
  const [own, oauth] = identity.split('**Pivota sign-in');
  assert.match(own, /ignores the `Mcp-Session-Id` header.*same signed `sid`/);
  assert.match(oauth, /no session claim.*`Mcp-Session-Id`.*Reuse it on create, update, get and complete.*USER_AUTH_REQUIRED/);
  assert.match(identity, /checkout\.context\.address_country.*requires_escalation.*continue_url/);
  assert.match(guide.buildAgentGuide(), /stable sid.*OAuth token lacks a session claim.*same Mcp-Session-Id/);

  // Check the copyable commands in the rendered reference, including the absence of mixed credentials.
  for (const [section, headers] of [
    [own, ['X-Agent-API-Key: ak_live_YOUR_KEY', 'X-Agent-User-JWT: USER_TOKEN_SIGNED_BY_YOUR_ISSUER']],
    [oauth, ['Authorization: Bearer ACCESS_TOKEN_FOR_THIS_USER', 'Mcp-Session-Id: YOUR_STABLE_SESSION_ID']],
  ]) {
    const commands = [...section.matchAll(/```bash\n([\s\S]*?)\n```/g)]
      .map(match => match[1]).filter(command => command.startsWith('curl -sS ' + UCP_RESOURCE + ' '));
    assert.equal(commands.length, 1);
    const [command] = commands;
    assert.deepEqual([...command.matchAll(/-H "([^"]+)"/g)].map(match => match[1]), ['Content-Type: application/json', ...headers]);
    const request = JSON.parse(command.split("--data '")[1].slice(0, -1));
    assert.equal(request.method, 'tools/call');
    assert.equal(request.params.name, 'create_checkout');
    const { checkout, meta } = request.params.arguments;
    assert.equal(meta['idempotency-key'], 'YOUR_UNIQUE_KEY');
    assert.equal(checkout.context.address_country, 'US');
    assert.deepEqual(checkout.line_items, [{ item: { id: 'sig_PRODUCT_ID' }, quantity: 1 }]);
  }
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

test('the short guide is public Markdown with canonical HTML, preserved reference and public-only sitemap', async () => {
  const response = GET();
  const md = await response.text();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Content-Type'), 'text/markdown; charset=utf-8');
  assert.ok(response.headers.get('Link').includes('<https://developer.pivota.cc/agents>; rel="canonical"'));
  assert.ok(response.headers.get('Link').includes('<https://developer.pivota.cc/llms.txt>; rel="describedby"'));
  assert.equal(md, guide.buildAgentGuide());
  assert.ok(md.startsWith('# ' + guide.GUIDE_TITLE));
  for (const section of guide.sections) assert.ok(md.includes('## ' + section.title));
  assert.ok(md.includes('Last reviewed ' + guide.GUIDE_REVIEWED));
  assert.deepEqual(sitemap().map(item => item.url), [
    'https://developer.pivota.cc/agents',
    'https://developer.pivota.cc/reference/rest',
    'https://developer.pivota.cc/reference/webhooks',
  ]);
  assert.equal(sitemap()[0].lastModified, guide.GUIDE_REVIEWED);
  const { rules, sitemap: location } = robots();
  assert.equal(location, 'https://developer.pivota.cc/sitemap.xml');
  assert.equal(rules.allow, '/');
  for (const path of ['/agents', '/agents.md', '/llms.txt', '/reference/rest', '/reference/webhooks', '/reference/webhooks.json', '/developers/openapi.json', '/partner-terms/2026-12-17']) {
    assert.ok(!rules.disallow.some(prefix => path.startsWith(prefix)), path);
  }
  for (const path of ['/settings', '/api-keys', '/orders', '/dashboard']) assert.ok(rules.disallow.includes(path), path);
  assert.match(md, /\(https:\/\/developer\.pivota\.cc\/llms\.txt\)/);
  assert.ok(text.split(FIRST_CALL)[0].includes('https://developer.pivota.cc/agents.md'));
  assert.doesNotMatch(md, /ak_(live|test)_[0-9a-f]{8,}|\b(?:\d[ -]?){15,16}\b|undefined|\[object|localhost/);
  for (const [, url] of md.matchAll(/\]\((.*?)\)/g)) {
    assert.match(url, /^https:\/\/(?:[a-z.]+\.)?pivota\.cc\//, url);
    assert.equal(new URL(url).search, '');
  }
});

test('the first example checks a merchant link before any search, OAuth or buyer action', () => {
  assert.equal(guide.sections[0].id, 'product-link');
  const md = guide.buildAgentGuide();
  for (const [source, limit] of [[md, 16000], [text, 65536]]) {
    assert.ok(Buffer.byteLength(source) <= limit);
    assert.equal(source.split(g.PRODUCT_LINK_CHECK).length, 2);
    assert.equal(source.split('```bash\n')[1].split('\n```')[0], g.PRODUCT_LINK_CHECK);
    assert.match(source.slice(0, source.indexOf(g.PRODUCT_LINK_CHECK)), /verified sandbox item.*first-call#checkout/);
    const positions = ['prepare_purchase', 'start_purchase', 'get_order', 'search_catalog', 'OAuth'].map(tool => source.indexOf(tool));
    assert.ok(positions.every((position, i) => position >= 0 && (!i || position > positions[i-1])));
  }
  const command = g.PRODUCT_LINK_CHECK;
  assert.equal(command.split('\n')[0].split(' ')[2], NATIVE_MCP_RESOURCE);
  assert.match(command, /X-Agent-API-Key: \$PIVOTA_API_KEY/);
  assert.match(command, /X-Agent-User-JWT: \$PIVOTA_BUYER_JWT/);
  const request = JSON.parse(command.split("--data '")[1].slice(0, -1));
  assert.equal(request.method, 'tools/call');
  assert.deepEqual(request.params, {
    name: 'prepare_purchase',
    arguments: {
      product_url: 'https://stride.example/products/retro-runner?variant=901',
      merchant_domain: 'stride.example', variant_id: '901', quantity: 1, market_country: 'US',
    },
  });
});

test('the public research example remains an anonymous, read-only search with its own response shape', () => {
  const md = guide.buildAgentGuide();
  const [first, rest] = md.split('## What can I try without an account?')[1].split('## Which endpoint');
  const command = first.split('```bash\n')[1].split('\n```')[0];
  assert.ok(command.includes(PUBLIC_MCP_RESOURCE));
  assert.match(command, /Content-Type: application\/json/);
  assert.doesNotMatch(first, /X-Agent-|Authorization|ak_(test|live)_|result\.content/);
  const request = JSON.parse(command.split("--data '")[1].slice(0, -1));
  assert.equal(request.method, 'tools/call');
  assert.deepEqual(request.params, { name: 'search_catalog', arguments: { query: 'vitamin c serum', market: 'US' } });
  for (const tool of PUBLIC_READ_TOOLS) assert.ok(first.includes('`' + tool + '`'), tool);
  assert.match(first, /result\.isError.*result\.structuredContent\.products/);
  assert.match(rest, /result\.content\[0\]\.text/);
  assert.match(md, /tools\/list.*get_offers/);
});

test('sandbox and live prerequisites, order confirmation and route-specific buyer identity stay explicit', () => {
  const md = guide.buildAgentGuide();
  assert.equal(md.includes('https://developer.pivota.cc/go-live'), GO_LIVE_ENABLED);
  assert.equal(md.includes('https://developer.pivota.cc/sandbox'), SANDBOX_ENABLED);
  assert.ok(md.includes(g.PURCHASE_MARKETS));
  assert.ok(md.includes('result._meta.sandbox === true'));
  assert.match(md, /Only the buyer can approve/);
  assert.match(md, /get_order.*Only `completed` confirms/);
  assert.match(UCP_AUTH, /Storefront checkout.*OAuth bearer token alone where supported/);
  assert.match(UCP_AUTH, /agentic_checkout pilot requires.*agent key plus X-Agent-User-JWT/);
  for (const source of [md, text]) assert.ok(source.includes(UCP_AUTH));
});

test('direct product links and conditional commission appear before either setup flow', () => {
  const intro = guide.buildGuideIntroduction();
  for (const source of [guide.buildAgentGuide(), text]) {
    const setup = '## How can my app turn';
    assert.ok(source.indexOf(setup) > 0);
    const opening = source.slice(0, source.indexOf(setup));
    assert.ok(opening.includes(intro));
    assert.match(opening, /own merchant product URL.*AgenPaz.*outside Pivota’s catalog.*buyer approval/);
    assert.match(opening, /Already use Stripe.*Keep your existing checkout.*Pilot AgenPaz.*MerchPaz.*same variant across stores/);
    assert.match(opening, /own product URLs to AgenPaz can qualify for commission in early access.*MerchPaz discovery is optional/);
    assert.match(opening, /written agreement and an active merchant program.*seller, market and purchase route.*verify.*qualifying sale/);
    assert.match(opening, /don’t need a referral link/);
  }
});

test('public guide and reference share the checkout, seller and referral decisions', () => {
  const md = guide.buildAgentGuide();
  const examples = guide.buildIntegrationExamples();
  for (const source of [md, text]) {
    assert.equal(source.split(examples).length, 2);
    for (const href of ['first-call#product-link', 'merchpaz#api', 'merchpaz#cps', 'merchpaz#attribution']) {
      assert.ok(source.includes('(https://pivota.cc/developers/' + href + ')'), href);
    }
  }
  const [checkout, offers, referrals] = examples.split('## ').slice(1);
  assert.match(checkout, /production key.*X-Agent-User-JWT/);
  assert.match(checkout, /prepare_purchase.*ineligible.*before starting/s);
  assert.match(checkout, /same buyer and session.*sid/);
  assert.match(checkout, /After consent.*start_purchase.*expected_unit_price_minor.*2200.*expected_currency.*USD/);
  assert.match(checkout, /start_purchase.*variant_id.*quantity.*selection\.merchant_domain.*returned `product_url`/);
  assert.match(checkout, /consent_version.*customer_email.*shipping_address.*new `idempotency_key`/);
  assert.match(checkout, /Omit `market_country` and `payment_preference`/);
  assert.match(checkout, /returned `consent_version` unchanged.*terms the buyer accepted/);
  assert.match(checkout, /order_id.*read_pending.*no link.*Whenever `next_action\.action_url`.*latest link unchanged.*add a card.*get_order.*even without a link/);
  assert.match(checkout, /only the buyer.*get_order.*only on `completed`.*never.*second checkout/);
  assert.match(offers, /authorized.*tools\/list.*get_offers.*product_id.*market/);
  assert.match(offers, /fictional.*US 9.*USD 22.*USD 26/);
  assert.match(offers, /stock.*get_product.*only one offer.*get_alternatives.*different shoe/);
  assert.match(referrals, /early-access program.*written agreement.*active merchant program.*production key.*does not guarantee credit/);
  assert.match(referrals, /own product URL through AgenPaz.*MerchPaz discovery is optional.*prepare_purchase.*purchase eligibility.*get_order.*completed.*commission separately/);
  assert.match(referrals, /Pivota referral.*affiliate_url.*unchanged.*without AgenPaz checkout.*click alone earns nothing/);
  assert.match(referrals, /existing affiliate network.*Third-party affiliate tracking does not carry through.*Pivota commission is separate.*Never open a second checkout/);
  assert.match(referrals, /MerchPaz manages program rules and attribution.*successful order alone does not establish commission credit/);
  assert.match(referrals, /agreement sets your share of net commission.*attribution window.*payout.*differ/);
  assert.match(referrals, /overlapping claims.*count each qualifying sale once/);
  assert.match(referrals, /Disclose.*commission.*Returns and cancellations can reverse credit/);
  assert.match(referrals, /pending credit.*return reverses.*Sandbox orders earn no commission/);
  assert.equal(new Set(guide.sections.map(section => section.id)).size, guide.sections.length);
  for (const section of guide.sections) assert.ok(md.includes('## ' + section.title));
});

test('coverage distinguishes store connections, assisted catalog setup and individual listings from checkout', () => {
  for (const source of [guide.buildAgentGuide(), text]) {
    assert.match(source, /Shopify, WooCommerce, Wix and BigCommerce can connect directly/);
    assert.match(source, /catalog setup for SHOPLINE, Shoplazza and Cafe24.*individual DHgate or Shopee listings/);
    assert.match(source, /store, item and buyer’s market.*Marketplace URLs are unsupported/);
    assert.doesNotMatch(source, /APAC|Asia Pacific|worldwide checkout/i);
  }
});

test('public references direct hosted payment links to REST and both AgenPaz environments to MCP polling', () => {
  const references = guide.buildPublicReferences();
  for (const source of [guide.buildAgentGuide(), text]) {
    assert.ok(source.includes(references));
    assert.match(source, /AgenPaz sends no purchase webhooks in either sandbox or production/);
  }
  const docs = text.indexOf('https://developer.pivota.cc/docs');
  assert.ok(docs > text.indexOf(references));
  assert.match(references, /openapi\.json.*without signing in.*X-API-Key/);
  for (const path of ['rest', 'webhooks', 'webhooks.json']) {
    assert.ok(references.includes('<https://developer.pivota.cc/reference/' + path + '>'));
    assert.ok(!robots().rules.disallow.some(prefix => ('/reference/' + path).startsWith(prefix)));
  }
  assert.match(references, /create_payment_link.*order ID over REST.*start_purchase.*MCP `get_order` in sandbox and production/);
  assert.match(text, /AgenPaz purchases use polling in both sandbox and production.*no webhooks/);
  assert.doesNotMatch(text, /REST and webhooks \(sign-in needed\)/);
});

test('the purchase reference separates product URL preparation, external tracking and Pivota attribution', () => {
  const rules = g.PRODUCT_URL_RULES.join(' ');
  assert.match(rules, /prepare_purchase.*does not establish commission eligibility/);
  assert.match(rules, /Standard AgenPaz checkout does not carry the external network’s tracking/);
  assert.match(rules, /own product URL can qualify.*without a MerchPaz search.*verify the sale and its attribution/);
  assert.match(rules, /outbound Pivota referral.*affiliate_url.*unchanged/);
  assert.match(rules, /After `start_purchase`, do not offer the store’s page while the order is open/);
});

test('signed-in earnings and sign-in distinguish eligible sales from automatic credit', () => {
  const read = path => fs.readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  const earnings = read('components/v2/pages/EarningsPage.tsx');
  const login = read('app/login/page.tsx');
  assert.match(login, /own product URL to AgenPaz or refer a shopper to a store.*Eligible sales attributed.*under your agreement/);
  assert.doesNotMatch(earnings, /Orders are credited to the agent that owns|if tracking parameters are stripped/i);
  assert.match(earnings, /commissionCoverage.*Your own product URL.*without a MerchPaz search.*private approval link unchanged/s);
  assert.match(earnings, /Pivota referral to a store.*affiliate_url.*unchanged.*No AgenPaz call is required/s);
  assert.match(earnings, /completed order alone cannot establish credit.*overlapping claims.*count each qualifying sale once.*Sandbox orders earn nothing/s);
  assert.match(earnings, /only if your network referral agreement includes them.*direct AgenPaz purchases separately/s);
  assert.match(earnings, /href=\{commissionGuide\}/);
  assert.match(earnings, /href=\{partnerContact\}/);
});

test('get_offers partner lookup, price verification and optional product-URL helpers are documented cleanly', () => {
  assert.ok(text.includes(OFFERS_WHERE));
  assert.ok(text.includes(OFFERS_EXAMPLE_CURL));
  assert.ok(text.includes(OFFERS_SIGNAL_FIELDS));
  for (const row of [...OFFERS_INPUT_FIELDS, ...OFFERS_ANSWER_FIELDS]) {
    assert.ok(text.includes(row.name) && text.includes(row.meaning), row.name);
  }
  for (const note of OFFERS_NOTES) assert.ok(text.includes(note.title) && text.includes(note.text), note.title);
  const request = JSON.parse(OFFERS_EXAMPLE_CURL.split("--data '")[1].slice(0, -1));
  assert.equal(request.method, 'tools/call');
  assert.deepEqual(request.params, {
    name: 'get_offers',
    arguments: {
      product_url: 'https://stride.example/products/retro-runner?variant=901',
      market: 'US',
    },
  });
  assert.match(guide.buildAgentGuide(), /gtin.*product_url.*price_is_informational.*prepare_purchase/);
  assert.match(text, /metadata\.reason.*gtin_invalid.*product_url_invalid/);
  assert.match(text, /execution_spec\.variant_id/);
  assert.doesNotMatch(text, /without a buyer token or opening a purchase|live_quote_required/);
  assert.match(text, /read_storefront_product.*create_product_selection.*buyer_url.*purchase_id/);
});
