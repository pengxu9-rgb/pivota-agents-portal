import { DOOR_EXAMPLES, FIRST_CALL, NATIVE_MCP_RESOURCE, OAUTH_METADATA_URL, UCP_RESOURCE, agentDoors } from '@/lib/agent-doors';
import { purchaseGuide, starter } from '@/lib/developer-journey';
import { GO_LIVE_ENABLED } from '@/lib/features';
import { SANDBOX_ITEM_CURL, SANDBOX_SEARCH_CURL } from '@/lib/sandbox-search';
import { EMPTY_REASONS, PRODUCT_FIELDS, SEARCH_ANSWER_FIELDS, SEARCH_ANSWER_NOTES, SEARCH_ANSWER_WHERE } from '@/lib/search-answer';

/**
 * /llms.txt: the integration docs as plain text, for a developer's own agent. The Docs page needs a sign-in and shows
 * one tab at a time, so an agent that fetches it reads almost nothing. Built from the same data as the page. Public:
 * no keys, no account data, no test card numbers, and never the name of a payment partner.
 */
export const PORTAL_ORIGIN = 'https://developer.pivota.cc';

const code = (text: string, language = 'bash') => ['```' + language, text, '```'].join('\n');

export function buildLlmsText(): string {
  const doors = agentDoors.map((door) => [
    `### ${door.label}`,
    '',
    `- Endpoint: ${door.endpoint}`,
    `- Transport: ${door.transport}`,
    `- Auth: ${door.auth}`,
    `- Best for: ${door.bestFor}`,
    ...(door.tools.length ? [`- Tools: ${door.tools.join(', ')}.${door.id === 'public_read' ? '' : ' Your key may have fewer: call tools/list.'}`] : []),
    ...(door.discovery ?? []).map((item) => `- ${item.label}: ${item.href}`),
  ].join('\n'));

  return [
    '# Pivota Developer Portal',
    '',
    '> How to connect an agent to Pivota: search products, compare offers, and place orders the buyer approves. This file has the MCP integration docs in plain text. No sign-in is needed to read it.',
    '',
    `- Sign up for a production key: ${PORTAL_ORIGIN}/signup`,
    `- Sandbox key and test tools (sign-in needed): ${PORTAL_ORIGIN}/sandbox`,
    `- Full docs, including REST and webhooks (sign-in needed): ${PORTAL_ORIGIN}/docs`,
    '- About Pivota and its public guides: https://pivota.cc/llms.txt',
    '',
    '## Rules',
    '',
    '- Keep keys on your server. Never put one in client code, a repository or a prompt.',
    '- Production keys start with `ak_live_`, sandbox keys with `ak_test_`. Each works only in its own environment.',
    '- Only the buyer can approve a purchase. Open the pages we return without changing the link, and never approve for the buyer.',
    '- Read the order status before you report success to the buyer.',
    '- The store that sold the order handles returns and refunds. Pivota cannot request them. Once an order is placed, `get_order` says who to contact in `after_sales`, and names the store when it is known.',
    '- Allow at least 45 seconds for a search.',
    '',
    '## First call',
    '',
    'Search on the native MCP door. It needs only your key.',
    '',
    code(FIRST_CALL),
    '',
    '## Read the search answer',
    '',
    SEARCH_ANSWER_WHERE,
    '',
    ...SEARCH_ANSWER_FIELDS.map((field) => `- \`${field.name}\`: ${field.meaning}`),
    '',
    PRODUCT_FIELDS,
    '',
    '### When no products come back',
    '',
    'Read `empty_reason`:',
    '',
    '| Value | What it means | What to do |',
    '| --- | --- | --- |',
    ...EMPTY_REASONS.map((row) => `| \`${row.name}\` | ${row.meaning} | ${row.action} |`),
    '',
    ...SEARCH_ANSWER_NOTES.flatMap((note) => [`### ${note.title}`, '', note.text, '']),
    '## Endpoints',
    '',
    'Pick one MCP door and do the whole journey there. Checkout ids from one door do not work on another, or on REST.',
    '',
    doors.join('\n\n'),
    '',
    '## Buyer identity',
    '',
    'Search, product and offer reads need only your key. Checkout and orders also need a verified buyer; without one they answer `USER_AUTH_REQUIRED`. Use one of these:',
    '',
    `**Your own users.** Register your token issuer once in the portal, under Settings → Buyer identity. Then send your key plus a token you sign, in \`X-Agent-User-JWT\`. The token needs \`iss\` (exactly as registered), \`sub\`, \`aud\` (as registered; the default is ${UCP_RESOURCE}), \`iat\`, \`exp\`, a \`kid\` that is in your JWKS, and a session id in \`sid\` that stays the same for the whole checkout.`,
    '',
    code(DOOR_EXAMPLES.federatedCall),
    '',
    `**Pivota sign-in (OAuth with PKCE).** Register your agent once, send each buyer to sign in, then call with their bearer token. Do not also send your API key. Server metadata: ${OAUTH_METADATA_URL}`,
    '',
    code(DOOR_EXAMPLES.oauthRegister),
    '',
    code(DOOR_EXAMPLES.oauthAuthorize, 'text'),
    '',
    code(DOOR_EXAMPLES.oauthToken),
    '',
    'Send your own idempotency key on every call that changes something, and reuse it only for an identical retry.',
    '',
    '## Test in the sandbox',
    '',
    'The sandbox uses a copy of the catalog. No card is charged and no order reaches a store. Every tool result has `result._meta.sandbox` set to true; stop if it is not.',
    '',
    code(SANDBOX_SEARCH_CURL),
    '',
    'Get an item that is ready for a test purchase:',
    '',
    code(SANDBOX_ITEM_CURL),
    '',
    `- Test purchase, step by step: ${purchaseGuide}`,
    `- Starter script (Node.js 20 or later): ${starter}`,
    '',
    '## Go live',
    '',
    `Use an \`ak_live_\` key on ${NATIVE_MCP_RESOURCE} and register your production token issuer. Live checkout is limited to US shipping addresses and USD. ${GO_LIVE_ENABLED
      ? `Finish the checks at ${PORTAL_ORIGIN}/go-live (sign-in needed). Live purchases then open on their own, with starter daily limits at first.`
      : 'It is by invitation, for approved agents and stores.'}`,
    '',
    'Questions: contact@pivota.cc',
    '',
  ].join('\n');
}
