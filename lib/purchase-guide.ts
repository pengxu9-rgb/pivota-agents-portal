import { NATIVE_MCP_RESOURCE } from '@/lib/agent-doors';

/**
 * How to buy with AgenPaz over MCP, start to finish. One source for Docs → Buy with AgenPaz and for /llms.txt, so a
 * partner's agent can build the whole flow without asking us anything.
 *
 * Facts come from PIVOTA-Agent: docs/orchestrated-purchase-tool.md, mcp-server/src/orchestratedPurchaseTool.js,
 * mcp-server/src/purchaseLink.js and the refusal texts in mcp-server/src/commerceToolSurface.js. Update this file when
 * they change. Public: no payment partner's name, no store's name, no test card number. `text` uses `backticks` for code.
 */
export type GuideStep = { title: string; text: string };
export type ErrorRow = { situation: string; answer: string; action: string };

export const PURCHASE_INTRO =
  'AgenPaz buys the item your buyer chose. The buyer approves on an AgenPaz page and pays there with their own card, so your agent never sees card data. Purchases are MCP calls only (JSON-RPC 2.0 over HTTP); there is no REST purchase API for partners. Every purchase call needs your key and a buyer token.';

export const TOKEN_RULES: string[] = [
  'Send it as `X-Agent-User-JWT` next to your key on every purchase call. Your server signs it with the key behind your registered JWKS URL.',
  'Sign with RS256 or ES256, or another asymmetric algorithm you selected when you registered the issuer.',
  '`iss` and `aud` match your registration exactly. An `iss` can belong to only one agent; register a second issuer for your staging environment.',
  '`sub` is your stable id for the buyer. We identify a buyer by `iss` plus `sub`.',
  '`sid` (or `session_id`) is a stable id for one purchase. Keep it the same on every call about that purchase.',
  'Set `iat` and `exp`. A token is refused once its `iat` is more than 1 hour old, or if it is in the future: keep your clock in sync.',
];

export const TOKEN_EXAMPLE = `{"iss":"https://auth.partner.example","aud":"AUDIENCE_YOU_REGISTERED","sub":"user_8f2c1a",
 "sid":"purchase_5d7e90","iat":1797400000,"exp":1797400600}`;

export const PURCHASE_STEPS: GuideStep[] = [
  {
    title: 'Check the item: `prepare_purchase`',
    text: 'Send `merchant_domain`, `product_url`, `variant_id`, `quantity` and `market_country`. The answer’s `selection` has the product name, variant, `currency` and `unit_price_minor`, read live from the store. The price does not include shipping, and in some countries not tax. The buyer sees the full total before approving. Nothing is ordered or reserved. In production you can leave out `variant_id` if `tools/list` does not require it: `status` is then `selection_required` and `variants` lists the choices. Ask the buyer to choose, then call again with that `variant_id`.',
  },
  {
    title: 'Confirm with the buyer',
    text: 'Show the store, product, variant, quantity and price from `selection`. Settle any size or shade before you go on.',
  },
  {
    title: 'Open the purchase: `start_purchase`',
    text: 'Send the same `merchant_domain`, `product_url`, `variant_id` and `quantity`. Copy `expected_unit_price_minor` and `expected_currency` from `selection`. Add `consent_version`, a new `idempotency_key`, `customer_email` and `shipping_address`. Leave out `market_country` and `payment_preference`. Save the `order_id` from the answer.',
  },
  {
    title: 'Give the buyer the AgenPaz link',
    text: 'When `next_action.action_url` is present, hand it to the buyer unchanged, including everything after `#`. Do this for every `next_action`, whatever its `kind`: the buyer may first add a card, then approve. Each `get_order` answer has a fresh link and `next_action.expires_at`; use the newest. Apps open it in an in-app browser tab, or the phone’s default browser, never an iframe or an embedded WebView: see “Opening buyer pages”. Treat the link as the buyer’s credential, and never approve for the buyer.',
  },
  {
    title: 'Follow it: `get_order`',
    text: 'Call `get_order` with the `order_id`, waiting `poll_after_seconds` between calls, until `status` is `completed`, `failed`, `refused` or `expired`. There are no webhooks for these purchases. If `reconciliation_required` is true or `retry_allowed` is false, keep polling the same order and never start another.',
  },
];

/** One sentence for the places that only need the rule; OPEN_LINK_RULES has the detail. */
export const OPEN_LINK_SUMMARY =
  'In a mobile app, open buyer pages in an in-app browser tab (SFSafariViewController on iOS, Chrome Custom Tabs on Android), so the buyer stays in your app. The phone’s default browser also works. Never use an iframe or an embedded WebView: passkeys may not work there.';

export const OPEN_LINK_RULES: string[] = [
  'This covers every page we give you for the buyer: adding a card, approving, checkout links, choosing a product, and baskets.',
  'Best in a mobile app: an in-app browser tab, meaning `SFSafariViewController` on iOS or Chrome Custom Tabs on Android. The buyer does not have to leave your app.',
  'Also fine: the phone’s default browser. iOS: `UIApplication.shared.open(url)`. Android: an `ACTION_VIEW` intent.',
  'Never: an iframe or an embedded WebView (WKWebView, Android WebView). The buyer’s passkey may not work there.',
  'In a messenger, send the link as a normal link. If it opens inside the messenger and the passkey does not appear, tell the buyer to choose “Open in browser”.',
  'On a website, open the link in a new browser tab.',
  'Keep the whole link, including everything after `#`.',
  'Do not wait for the page to return the buyer to your app. Poll `get_order` and update your own screen when the state changes.',
];

export const CATALOG_PURCHASE =
  'To buy a product you found with `search_catalog`, call `get_product`, then `start_purchase` with `merchant_id` and `product_id` in place of `merchant_domain` and `product_url`. Use the seller id that `get_product` accepts, never `external_seed` (it answers `NO_MERCHANT_OFFER`). Send `get_product`’s current price, and `variant_id` when it lists more than one variant. The rest is the same.';

export const FIELD_FORMATS: { name: string; meaning: string }[] = [
  {
    name: 'shipping_address.phone',
    meaning: 'International format, for every country: `+`, the country code, then the number. Examples: `+14155550100` (US), `+6561234567` (Singapore). Leave out a leading zero that is only dialled inside the country: `+442079460958`, not `+44 (0)20 7946 0958`. If the buyer gave no country code, ask for it. Do not guess it from the address.',
  },
  { name: 'shipping_address.name', meaning: 'Full name, given name first, with a space. A single word is refused.' },
  {
    name: 'shipping_address',
    meaning: 'Required: `name`, `phone`, `address_line1`, `city` and `country` (two letters). Also send `state` and `postal_code` where the country uses them. `address_line2` is optional.',
  },
  { name: 'variant_id', meaning: 'A string, not a number. For Shopify stores it is digits only.' },
  { name: 'expected_unit_price_minor', meaning: 'The unit price you showed the buyer, in minor units: 1199 is USD 11.99. JPY has no minor unit, so 1200 is ¥1,200. (`search_catalog` prices are in main units.)' },
  { name: 'idempotency_key', meaning: 'At least 8 printable ASCII characters; a UUID works. Use one key per purchase, and the same key only to repeat the identical call.' },
  {
    name: 'consent_version',
    meaning: 'A tag of 1 to 32 characters that names the version of your purchase terms this buyer accepted in your product, for example `terms-2026-12`. You choose it, and you do not need to register it with us. It is stored with the purchase, so never invent an acceptance. If `prepare_purchase` returns a `consent_version`, send that one back unchanged.',
  },
  { name: 'customer_email', meaning: 'Required, unless the buyer token carries `email`; then we use that address.' },
];

export const PRODUCT_URL_RULES: string[] = [
  'Production serves the US (`US`, USD), Canada (`CA`, CAD), Hong Kong (`HK`, HKD) and Japan (`JP`, JPY). The item is priced in that market’s currency and ships inside that country. The sandbox serves `US` and USD only.',
  'The product does not need to be in our catalog, and you do not need to send us store names or a list of URLs. `prepare_purchase` tells you whether we can buy an item.',
  'Send the store’s own product page, such as `https://shop.example/products/item`. Remove language and collection parts from the path. A matching `variant=` and utm, gclid, fbclid or srsltid parameters are fine. Cart and checkout URLs are refused.',
  'Do not send `url` or `canonical_url` from `get_product`: those are Pivota pages.',
  'Shopify product pages work in every market above. Some other US stores work too, one unit at a time.',
  '`quantity` is 1 to 10. Items we have not seen before can be bought one at a time.',
  'No email or address yet? If `tools/list` shows `collect_shipping`, send `collect_shipping: true` and leave out `customer_email` and `shipping_address`. The buyer enters them on the AgenPaz page. This is for US product URLs, and is not in the sandbox.',
];

export const ORDER_STATES: { name: string; meaning: string }[] = [
  { name: 'routing', meaning: 'We are opening the purchase.' },
  { name: 'needs_payment_method', meaning: 'The buyer needs to open the link and add or choose a card.' },
  { name: 'locking', meaning: 'We are getting the store’s total with tax and shipping.' },
  { name: 'awaiting_buyer_authorization', meaning: 'The buyer needs to open the link and approve.' },
  { name: 'placing', meaning: 'Approved. The order is being placed.' },
  { name: 'completed', meaning: 'The order is placed. This is the only state that means success.' },
  { name: 'failed`, `refused`, `expired', meaning: 'The purchase is over. Tell the buyer, and start a new one only if they ask.' },
];

export const ORDER_NOTES: string[] = [
  'Money is in `totals`, in minor units: `our_price_minor`, `quoted_total_minor`, `shipping_minor`, `tax_minor`, `final_total_minor` and `currency`. A value is missing or empty until it is known. Shipping can cost more than the item.',
  'Returns and refunds are handled by the store. On a placed order, `after_sales` says so and gives `store_domain` when we know it.',
];

export const ERROR_SHAPE =
  'A refused call is HTTP 200 with `result.isError: true`. `result.content[0].text` is JSON: `{"error": {"code", "message", "retriable", "detail", "recovery"}}`. Read `code` first, then `detail.reason` and `detail.refusal_code`, and follow `recovery`. A bad key or malformed JSON-RPC gives a JSON-RPC `error` instead.';

export const PURCHASE_ERRORS: ErrorRow[] = [
  { situation: 'No buyer token, a token we cannot verify, or no `sid`', answer: '`USER_AUTH_REQUIRED`', action: 'Fix the token.' },
  { situation: 'Key or token refused when the purchase is checked', answer: '`OPERATION_NOT_ALLOWED`, `caller_credentials_rejected`', action: 'Check the key, the algorithm, the issuer and `iat`. Do not retry unchanged.' },
  { situation: 'Missing, malformed or unknown field; cart or checkout URL; URL on another domain', answer: '`INVALID_ARGUMENTS`', action: 'The message names the field. Fix it and send again.' },
  { situation: 'An address or phone the checkout cannot use', answer: '`OPERATION_NOT_ALLOWED`, `invalid_address`', action: 'Check the phone format first. Ask the buyer, then start again with a new key.' },
  { situation: 'No email', answer: '`QUOTE_REQUIRED`, `detail.missing_fields`', action: 'Send `customer_email`.' },
  { situation: 'A country or currency we do not serve', answer: '`MARKET_NOT_SUPPORTED`', action: 'Do not retry. `detail.supported_markets` lists the ones we serve.' },
  { situation: 'We cannot buy this item', answer: '`OPERATION_NOT_ALLOWED` with one of the causes below', action: 'Do not start a purchase for it. Offer another item or store.' },
  { situation: 'The price moved', answer: '`PRICE_CHANGED`', action: 'Check the price again, show the buyer the new one, and start again with a new key.' },
  { situation: 'Too many checks of one store', answer: '`STORE_CHECK_RATE_LIMITED`', action: 'Wait `detail.retry_after_seconds`, then repeat the same call.' },
  { situation: 'If your agent has a daily limit and it is used up', answer: '`OPERATION_NOT_ALLOWED`, `agent_daily_limit_reached`', action: 'Do not retry today. The limit resets at 00:00 UTC.' },
  { situation: 'Same key, different details', answer: '`OPERATION_NOT_ALLOWED`, `purchase_idempotency_conflict`', action: 'Read the existing purchase with `get_order`. Use a new key only for a different purchase.' },
  { situation: 'The buyer already has an open purchase of this item', answer: '`OPERATION_NOT_ALLOWED`, `purchase_in_progress`', action: 'Read `detail.purchase_id` with `get_order`. A new key could charge the buyer twice.' },
  { situation: 'Timeout, HTTP 5xx, or outcome unknown', answer: '`CHECKOUT_OUTCOME_UNKNOWN`', action: 'Repeat the exact same call with the same key. Do not change the key, the item or the payment method: the purchase may exist.' },
  { situation: '`get_order` could not read the order just now', answer: '`MERCHANT_UNAVAILABLE`', action: 'Poll again. Never start a second purchase.' },
  { situation: 'Unknown `order_id`, or another buyer’s', answer: '`QUOTE_NOT_FOUND`', action: 'Check the `order_id` and the token’s `sub`.' },
];

export const REFUSAL_CAUSES =
  'Causes when we cannot buy an item: `merchant_not_eligible`, `merchant_not_purchasable` and `seller_excluded` (we do not buy from this store), `row_not_found` (we could not confirm the page), `row_variant_unverified` and `row_variant_ambiguous` (we could not confirm the variant), `product_ambiguous`, and `amount_over_limit`. `not_available` (or `prepare_not_authorized`) means purchases are not on for your agent yet: in production, see the Go live page; in the sandbox, wait up to 30 minutes after you register your issuer.';

export const SANDBOX_PURCHASE: string[] = [
  'The flow and answers are the same, but simulated: no card is charged and no order reaches a store. Every tool result has `_meta.sandbox` set to true.',
  'Get a test item from `GET https://sandbox.mcp.pivota.cc/sandbox/checkout-examples`, sending only `X-Agent-API-Key`. Any other credential header or a cookie answers 403. Use only these items: most stores in sandbox search cannot be bought from there.',
  'Buy it by catalog id: send the example’s `merchant_id`, `product_id`, `variant_id`, `quantity`, `expected_unit_price_minor` and `expected_currency` to `start_purchase`. This works for every sandbox agent, and it counts for the Go live check.',
  'Product URLs open by themselves once your sandbox key is active and your sandbox buyer issuer is registered. The check runs three times an hour, so allow about 30 minutes; you do not need to contact us. Then send the example’s `merchant_domain`, `product_url` and `variant_id`, when it has them, to `prepare_purchase`. The steps after `start_purchase` are the same.',
  'Until then `prepare_purchase` answers `not_available`: use the catalog ids. If it still does after 30 minutes, check that your key is active and your issuer’s JWKS URL can be read.',
  'Always send `shipping_address`: the sandbox page does not collect one.',
  'The test card and one-time code are on the Sandbox page of the portal (sign-in needed).',
];

export const GO_LIVE_STEPS: string[] = [
  'On the Sandbox page, choose Set up sandbox, save the `ak_test_` key, and register the buyer issuer you will test with. Use a separate signing key for the sandbox.',
  'Complete one sandbox purchase.',
  'Register your production buyer issuer under Settings → Buyer identity.',
  'Create an `ak_live_` key on the API keys page.',
  'On the Go live page, the account owner reads and accepts the partner terms.',
  'Purchases open on their own once every check passes. The checks run again within 30 minutes. There is no review, and the page shows what is still missing.',
];

const call = (name: string, args: string) => `curl -sS ${NATIVE_MCP_RESOURCE} \\
  -H "Content-Type: application/json" \\
  -H "X-Agent-API-Key: $PIVOTA_API_KEY" \\
  -H "X-Agent-User-JWT: $PIVOTA_BUYER_JWT" \\
  --data '{"jsonrpc":"2.0","id":1,"method":"tools/call",
    "params":{"name":"${name}","arguments":${args}}}'`;

export const PURCHASE_EXAMPLES = {
  prepare: call('prepare_purchase', `{
      "merchant_domain":"shop.example",
      "product_url":"https://shop.example/products/item",
      "variant_id":"40000000000001",
      "quantity":1,
      "market_country":"US"}`),
  start: call('start_purchase', `{
      "merchant_domain":"shop.example",
      "product_url":"https://shop.example/products/item",
      "variant_id":"40000000000001",
      "quantity":1,
      "expected_unit_price_minor":1199,
      "expected_currency":"USD",
      "consent_version":"terms-2026-12",
      "idempotency_key":"YOUR_UNIQUE_KEY",
      "customer_email":"buyer@example.com",
      "shipping_address":{
        "name":"Alex Doe",
        "phone":"+14155550100",
        "address_line1":"123 Main St",
        "city":"San Francisco",
        "state":"CA",
        "postal_code":"94105",
        "country":"US"}}`),
  getOrder: call('get_order', '{"order_id":"ORDER_ID_FROM_START_PURCHASE"}'),
  orderAnswer: `{"order_id":"pp_EXAMPLE","status":"needs_payment_method",
 "totals":{"currency":"USD","our_price_minor":1199},
 "poll_after_seconds":30,
 "next_action":{"kind":"card_binding",
   "action_url":"https://pay.agenpaz.com/EXAMPLE#t=EXAMPLE",
   "expires_at":"2026-12-22T08:30:00Z"}}`,
};
