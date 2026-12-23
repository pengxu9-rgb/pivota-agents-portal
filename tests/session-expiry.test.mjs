import test from 'node:test';
import assert from 'node:assert/strict';
import { isSessionOver } from '../lib/session-expiry.ts';

test('an expired or invalid portal session is over', () => {
  assert.equal(isSessionOver(401, 'Token has expired', 'Bearer a', 'a'), true);
  assert.equal(isSessionOver(401, 'Invalid token', 'Bearer a', 'a'), true);
});

test('other refusals keep the session', () => {
  for (const detail of ['Invalid API key', 'Invalid email or password', 'Missing or invalid agent credentials', { error: 'unauthorized' }, undefined]) {
    assert.equal(isSessionOver(401, detail, 'Bearer a', 'a'), false);
  }
  for (const status of [403, 500, undefined]) {
    assert.equal(isSessionOver(status, 'Token has expired', 'Bearer a', 'a'), false);
  }
});

test('a late answer to an older session does not end the new one, and it ends only once', () => {
  assert.equal(isSessionOver(401, 'Token has expired', 'Bearer old', 'new'), false);
  assert.equal(isSessionOver(401, 'Token has expired', 'Bearer old', null), false);
  assert.equal(isSessionOver(401, 'Token has expired', undefined, null), false);
});
