import test from 'node:test';
import assert from 'node:assert/strict';
import { requestSandboxSetup, consumeSandboxSetup } from '../lib/sandbox-entry.ts';

test('only a deliberate setup handoff authorizes the next visit, once, for the matching agent', () => {
  assert.equal(consumeSandboxSetup('agent_a'), false);
  requestSandboxSetup('agent_a');
  assert.equal(consumeSandboxSetup('agent_a'), true);
  assert.equal(consumeSandboxSetup('agent_a'), false);
  requestSandboxSetup('agent_a');
  assert.equal(consumeSandboxSetup('agent_b'), false);
  assert.equal(consumeSandboxSetup('agent_a'), false);
});
