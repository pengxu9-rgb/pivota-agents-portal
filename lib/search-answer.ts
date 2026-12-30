/**
 * How to read a `search_catalog` answer on the native MCP door. One source for Docs → MCP & UCP and for /llms.txt.
 *
 * The field list is PIVOTA-Agent's mcp-server/src/partnerSearchAnswer.js: a field that is not listed there is not sent.
 * Update this file when that one changes. `text` uses `backticks` for code; both readers understand them.
 */
export type AnswerRow = { name: string; meaning: string; action: string };

export const SEARCH_ANSWER_WHERE =
  'These fields are for the native MCP door. Parse the JSON in `result.content[0].text`. First check for a JSON-RPC `error` or `result.isError`, even on HTTP 200.';

export const SEARCH_ANSWER_FIELDS: { name: string; meaning: string }[] = [
  { name: 'products', meaning: 'The products from our own catalog. Read them from here, and read the lists from other sources too.' },
  { name: 'total`, `page`, `page_size', meaning: 'Paging. Ask for the next page with `page`; `page_size` can be 1 to 50.' },
  { name: 'reply', meaning: 'Text you can show the buyer.' },
  { name: 'clarification', meaning: 'A question to ask the buyer before searching again. It can come with products.' },
  { name: 'empty_reason', meaning: 'Why no products came back. See “When no products come back” below.' },
  { name: 'market_assumed', meaning: 'You sent no `market`, so the search was answered for a US buyer. Send the buyer’s two-letter country, for example `"market": "US"`.' },
  { name: 'shopify_catalog_results`, `affiliate_catalog_results', meaning: 'Products from other sources, when your agent has access to them. Either list can hold what `products` does not. See “Products from Shopify’s catalog” below.' },
  { name: 'metadata', meaning: 'Signs that the answer is incomplete. See “Incomplete answers” below.' },
];

export const PRODUCT_FIELDS =
  'Useful fields on each product: `product_id`, `title`, `brand`, `price` with `currency` (main units, so 131 is 131.00), `in_stock`, `merchant_id`, `merchant_name`, `image_url`, `url` (Pivota page) and `destination_url` (seller page). Any of them can be missing. Prices can change: call `get_offers` or `get_product` before you quote one to the buyer.';

export const EMPTY_REASONS: AnswerRow[] = [
  { name: 'no_match', meaning: 'The search ran and found nothing.', action: 'Try different or broader words.' },
  {
    name: 'filtered_out',
    meaning: 'Products were held back, or we do not price for the buyer’s country.',
    action: 'Do not tell the buyer the product does not exist.',
  },
  {
    name: 'upstream_degraded',
    meaning: 'The search did not finish.',
    action: 'Do not tell the buyer the product is unavailable. Wait a moment, then try once more.',
  },
];

export const SEARCH_ANSWER_NOTES: { title: string; text: string }[] = [
  {
    title: 'Empty, with no empty_reason',
    text: 'Read `clarification` or `reply`: we are asking the buyer a question or saying what to do next. Products from another source may also be present.',
  },
  {
    title: 'Products from Shopify’s catalog',
    text: 'Read `shopify_catalog_results` as well as `products`, also when `products` is empty. Both lists answer the same search, so choose by how well a product fits the buyer’s words, not by the list it comes from. Each product has a `title`, the store’s `merchant_domain` and its options in `catalog_variants`, each with a `title` and its own `product_url`. `brand` and `image_url` are there when the catalog sends them. `catalog_list_price` (minor units) and `catalog_available` are for information only. Let the buyer choose the option, then send its `product_url` to `prepare_purchase`, which confirms the price and the stock with the store. Keep the links as they are. Load a picture directly from its address, and do not store it.',
  },
  {
    title: 'A country we do not price for',
    text: '`metadata.search_decision.decision_lock_reason` is `buyer_market_has_no_pricing_currency`. Check that you sent one two-letter country code. If it was right, do not retry: tell the buyer we cannot show prices for that country.',
  },
  {
    title: 'Incomplete answers',
    text: 'If `metadata.partial`, `metadata.discovery.partial` or `metadata.external_seed_incomplete` is true, some sources did not answer. Use the products you have, and do not say anything else is unavailable.',
  },
  {
    title: 'Changed in December 2026',
    text: 'Answers are smaller. `beauty_expert_v1`, `intent`, and diagnostic fields in `metadata` such as `query_source`, `route_health` and `service_version` are no longer sent. `results` is no longer sent when it repeats `products`: read `products`. Instead of `metadata.external_seed_query_timeout`, read `metadata.external_seed_incomplete` and `metadata.external_seed_skip_reason`. Fields inside each product did not change. The sandbox may still send the old fields; do not rely on them.',
  },
];

export const OFFERS_WHERE =
  'Call `get_offers` on the native MCP door with `X-Agent-API-Key` to compare sellers for one product. Check `tools/list` first: `product_id` works whenever `get_offers` is listed, while `gtin`, `product_url` and `product` work when those properties appear on `get_offers` in `tools/list`. Parse the JSON in `result.content[0].text`: `{ "subject", "best_offer", "signals", "metadata" }`.';

export const OFFERS_EXAMPLE_CURL = `curl -sS https://commerce.mcp.pivota.cc/mcp \\
  -H "Content-Type: application/json" \\
  -H "X-Agent-API-Key: $PIVOTA_API_KEY" \\
  --data '{"jsonrpc":"2.0","id":2,"method":"tools/call",
    "params":{"name":"get_offers",
      "arguments":{
        "product_url":"https://stride.example/products/retro-runner?variant=901",
        "market":"US"}}}'`;

export const OFFERS_INPUT_FIELDS: { name: string; meaning: string }[] = [
  { name: 'product_id', meaning: 'A catalog id from `search_catalog` (legacy `product_group_id` accepts only `sig_…` ids when still listed). Any catalog id or top-level `variant_id` takes precedence over and suppresses `gtin`, `product_url` and `product`.' },
  { name: 'gtin', meaning: 'When listed on `get_offers` in `tools/list` and no catalog id or top-level `variant_id` is sent: an 8, 12, 13 or 14-digit GS1 barcode with a valid check digit (takes precedence over `product_url` in stored-catalog matching if both are sent).' },
  { name: 'product_url', meaning: 'When listed on `get_offers` in `tools/list` and no catalog id or top-level `variant_id` is sent: a merchant `http` or `https` product page URL. Keep any `?variant=…` selector inside `product_url` rather than sending top-level `variant_id`.' },
  { name: 'product', meaning: 'When listed on `get_offers` in `tools/list`: optional `{ "brand", "title", "variant_title" }` context (up to 300 characters per field) for live matching when a `gtin` or `product_url` item is outside our stored catalog.' },
  { name: 'market', meaning: 'The buyer’s two-letter country code, for example `"US"`. Always send it explicitly: omitting `market` sets `market_assumed` (`US`) and skips live cross-store offer matching.' },
  { name: 'limit`, `variant_id', meaning: '`limit` caps returned offers (`1` to `10`, default `10`). Top-level `variant_id` is accepted only when listed on `get_offers` in `tools/list`, and filters a `product_id` lookup to one option from an offer’s `variants` (never send it with `product_url` or `gtin`).' },
];

export const OFFERS_ANSWER_FIELDS: { name: string; meaning: string }[] = [
  { name: 'best_offer', meaning: 'The highest-ranked sellable offer signal in the buyer’s market currency, or empty when no comparable offer qualifies. Informational offers (`price_is_informational: true`) never displace a stored or verified sellable offer, though one can appear here when no stored offer matched.' },
  { name: 'signals', meaning: 'Up to `limit` offer entries (`signal_type: "offer"`). Read each offer’s fields from `signal.value` and its observation timestamp from `signal.freshness.observed_at`.' },
  { name: 'metadata.reason', meaning: 'Explains an empty (`signals: []`) or validation-refused answer on HTTP 200 without setting `result.isError`, for example `gtin_invalid`, `product_url_invalid`, `product_invalid`, `market_invalid`, `market_not_priced` or `no_offer_in_market_currency`.' },
  { name: 'metadata.subject_resolution', meaning: 'Present on valid non-empty `gtin`, `product_url` or `product` lookups when partner resolution is active. Reports `by` and `status`: `resolved`, `ambiguous`, `unresolved` (with `live_resolved: true` when live matching added offers), or `unavailable` (`retriable: true`).' },
  { name: 'metadata.best_price`, `metadata.live_lane', meaning: 'Which offer won the fresh-price comparison, and whether live Global Catalog matching (`mode: "serve"`, `added_offers_count`, `status`) added competing offers.' },
];

export const OFFERS_SIGNAL_FIELDS =
  'Useful fields in each offer’s `value`: `merchant_id`, `merchant_name`, `price` with `currency` (main units, so 22 is 22.00), `in_stock`, `merchant_price_verified`, `stock_verified`, `price_stale`, `price_as_of`, `url`, `affiliate_url`, `purchase_route` and `execution_spec` (`merchant_domain`, `pdp_url`, `cart_url`, `variant_id`, `expected_item_total`, `expected_currency`). Competing offers matched live from Shopify’s catalog also carry `source: "shopify_global_catalog"`, `merchant_domain`, `product_url`, `variant_id` (a `gid://shopify/ProductVariant/…` Global Catalog GID — use numeric `execution_spec.variant_id` for `prepare_purchase`), `catalog_list_price` (a number in main units) and `price_is_informational`.';

export const OFFERS_NOTES: { title: string; text: string }[] = [
  {
    title: 'Verified vs informational prices',
    text: 'Treat an offer with `merchant_price_verified: true` and `in_stock: true` (without `price_stale: true`) as confirmed with the store at `price_as_of`. If `price_is_informational` is true (`source: "shopify_global_catalog"`), or `price_stale` is true, treat `price` as informational and confirm with `prepare_purchase` before quoting a checkout total: pass `execution_spec.merchant_domain` (or `merchant_domain`), `product_url` (or `execution_spec.pdp_url`) and the numeric `execution_spec.variant_id` (do not pass a `gid://shopify/ProductVariant/…` GID or a Pivota `url` page). Note the units: `get_offers` reports `price` and `catalog_list_price` as numbers in main units, whereas `catalog_list_price` inside `search_catalog`’s `shopify_catalog_results` (`{ "amount_minor", "currency" }`) and `unit_price_minor` in `prepare_purchase` use minor units.',
  },
  {
    title: 'Comparing against your own channel',
    text: 'If your app already has a product URL or barcode from another channel and `tools/list` exposes `product_url` or `gtin` on `get_offers`, call `get_offers` with `product_url` or `gtin` and explicit `market` (without `product_id` or top-level `variant_id`) to check competing stores. Compare a verified (or `prepare_purchase`-confirmed) offer against your own channel’s price. Whether a MerchPaz offer wins or your own product URL wins, run the exact same `prepare_purchase` → `start_purchase` → `get_order` checkout flow.',
  },
];
