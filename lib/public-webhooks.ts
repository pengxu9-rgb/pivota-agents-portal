// Static delivery contract. No portal clients, account settings or delivery history.
export const webhookReference = {
  version: 1,
  method: 'POST',
  contentType: 'application/json',
  scope: {
    order: 'Supported production order integrations with the event enabled.',
    api: 'Operational events where subscribed and available.',
    purchase: 'Separate purchase integrations only where delivery is explicitly enabled. A catalog entry does not grant access.',
    webhook: 'Manual test for a configured production endpoint.',
  },
  polling: {
    start_purchase: 'For AgenPaz in sandbox and production, poll MCP get_order with the same buyer and session. Respect poll_after_seconds. Only completed confirms placement. Do not wait for a webhook.',
    ucp: 'Poll get_checkout for UCP checkouts.',
  },
  headers: {
    'X-Pivota-Event': 'Event type. Use the verified body type for routing.',
    'X-Pivota-Delivery': 'Delivery identifier for troubleshooting.',
    'X-Pivota-Timestamp': 'Unix time in seconds. Use the exact header value when verifying.',
    'X-Pivota-Signature': 'v1= followed by the lowercase hex HMAC-SHA256 of the timestamp, a period and the original body bytes, using the webhook signing secret.',
  },
  delivery: {acknowledge: '2xx', retryOn: ['network error', 'timeout', '408', '429', '5xx'], maxAttempts: 6, deduplicateBy: 'id'},
  events: {
    'order.created': 'An order was created. Payment may still be pending.',
    'order.payment_attempted': 'The buyer reached the payment attempt.',
    'order.payment_succeeded': 'The payment succeeded. Check order completion separately.',
    'order.payment_failed': 'A payment attempt failed.',
    'order.completed': 'The order completed.',
    'order.cancelled': 'The order was cancelled.',
    'order.refunded': 'A refund was issued.',
    'api.auth_failed': 'An authenticated request failed authorization.',
    'api.rate_limited': 'A request hit a rate limit or quota.',
    'api.request_failed': 'An application or validation error interrupted a request.',
    'purchase.action_required': 'The buyer must take action on a hosted page.',
    'purchase.completed': 'The merchant order was placed.',
    'purchase.failed': 'The purchase failed, was refused or expired.',
    'webhook.test': 'A test delivery from webhook settings. No order is placed.',
  },
  envelope: {
    type: 'object',
    required: ['id', 'type', 'created_at', 'data'],
    properties: {
      id: {type: 'string', description: 'Stable event ID across retries'},
      type: {type: 'string', description: 'Event name'},
      created_at: {type: 'string', format: 'date-time'},
      data: {type: 'object', description: 'Fields depend on the event and integration'},
    },
  },
  examples: [
    {
      id: 'evt_example_order', type: 'order.created', created_at: '2026-12-27T01:07:00+00:00',
      data: {order_id: 'ord_example', merchant_id: 'merch_example', total_amount: 22, currency: 'USD', payment_intent_id: 'pi_example'},
    },
    {
      id: 'evt_example_test', type: 'webhook.test', created_at: '2026-12-27T01:08:00+00:00',
      data: {message: 'Pivota webhook test delivery', agent_id: 'agent_example', triggered_by: 'developer_portal'},
    },
  ],
} as const;

// Copyable Node example. Verify the original bytes before parsing JSON.
export const verifyExample = `import { createHmac, timingSafeEqual } from 'node:crypto';

export function verifyPivotaSignature({ rawBody, timestamp, signature, secret }) {
  if (!Buffer.isBuffer(rawBody) || typeof secret !== 'string' || !secret ||
      typeof timestamp !== 'string' || !/^\\d+$/.test(timestamp) ||
      typeof signature !== 'string' || !/^v1=[a-f0-9]{64}$/.test(signature)) {
    return false;
  }
  const expected = createHmac('sha256', secret)
    .update(timestamp + '.')
    .update(rawBody)
    .digest();
  return timingSafeEqual(expected, Buffer.from(signature.slice(3), 'hex'));
}`;
