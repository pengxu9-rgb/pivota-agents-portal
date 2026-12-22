import assert from 'node:assert/strict';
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
