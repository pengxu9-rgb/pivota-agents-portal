import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import test from 'node:test';
import { activation, collect } from '../scripts/sandbox-activation.mjs';

const start = '2026-09-01';
const end = '2026-09-08';
const id = n => 'agent_' + String(n).padStart(16, '0');
const at = hours => new Date(Date.parse(start) + hours * 3600000).toISOString();
const account = (...ids) => ({
  signup: at(0), links: ids.map(n => ({ agent: id(n), linkedAt: at(1), unlinkedAt: null })),
});
const order = (n, hour) => ({ agent: id(n), at: at(hour) });
const search = (n, hour, extra = {}) => ({
  timestamp: at(hour), insertId: String(n),
  jsonPayload: {
    msg: 'mcp tools/call complete', tool: 'search_catalog', outcome: 'ok',
    status: 200, is_error: false, result_count: 3,
    ...(n ? { door: 'mcp', tier: 'authenticated', caller_agent_id: id(n) } : { door: 'public_mcp', tier: 'public' }),
    ...extra,
  },
});
const inputs = {
  start, end, accounts: [account(1)], sandboxCalls: [search(1, 2)],
  orders: [order(1, 3)], publicCalls: [search(0, 1)],
};
const result = { start, end, newAccounts: 1, searched: 1, activated: 1, anonymousSearches: 1 };

test('count each account once, including signups with no link, keeping anonymous calls separate', () => {
  const output = activation({
    ...inputs,
    accounts: [account(1, 2), account(), account(3)],
    sandboxCalls: [search(2, 5), search(1, 4), search(1, 2), search(1, 2)],
    orders: [order(1, 6), order(1, 3), order(2, 7), order(3, 4)],
    publicCalls: [search(0, 1), search(0, 1), search(0, 3), search(0, 4, { synthetic: true })],
  });
  assert.deepEqual(output, { ...result, newAccounts: 3, anonymousSearches: 2 });
});

test('the search precedes completion on the same linked sandbox agent in the first 168 hours', () => {
  const accounts = [account(1, 2), account(3), account(4), account(5), account(6), account(7)];
  accounts[2].links[0].unlinkedAt = at(5);
  accounts[4].signup = at(48);
  const output = activation({
    ...inputs, accounts,
    sandboxCalls: [search(1, 3), search(3, 3), search(4, 4), search(5, 0), search(6, 200), search(7, 168)],
    orders: [
      order(1, 2), order(1, 3), order(2, 4), // different link
      order(3, 168), order(4, 5), order(5, 3), // end excluded, unlinked, search before link
      order(6, 215), order(7, 169), // late signup still gets seven days
    ],
  });
  assert.deepEqual(output, { ...result, newAccounts: 6, searched: 4 });
});

test('only successful nonempty partner searches qualify, even for HTTP 200', () => {
  for (const extra of [
    { synthetic: true }, { synthetic_classified: true }, { synthetic_listed_invalid: true },
    { tier: 'first_party' }, { tier: 'unauthenticated' }, { caller_loopback: true },
    { caller_auth_mode: 'mcp_oauth', caller_agent_id: undefined },
    { is_error: true }, { status: 503 }, { outcome: 'tool_error' }, { outcome: 'rpc_error' },
    { result_count: 0 }, { upstream_status: 'failed' },
  ]) {
    assert.deepEqual(activation({ ...inputs, sandboxCalls: [search(1, 2, extra)] }),
      { ...result, searched: 0, activated: 0 });
  }
  assert.deepEqual(activation({ ...inputs, sandboxCalls: [
    search(1, 2, { door: 'ucp_mcp', result_count: 0, shopify_result_count: 1 }),
  ] }), result);
});

test('reject missing sources, inconsistent ownership, invalid dates and immature windows', () => {
  for (const extra of [
    { accounts: null }, { orders: null }, { publicCalls: [] }, { sandboxCalls: [] },
    { publicCalls: [search(1, 1)] }, { sandboxCalls: [search(0, 2)] },
    { sandboxCalls: [search(1, 2, { caller_agent_id: undefined })] },
    { accounts: [account(1), account(1)] }, { orders: [{ agent: id(1), at: 'invalid' }] },
    { start: '2026-02-30' }, { start: end }, { end: '2999-12-31' },
  ]) assert.throws(() => activation({ ...inputs, ...extra }));
});

const env = {
  PROD_PGSERVICE: 'prod', SANDBOX_PGSERVICE: 'test',
  QA_USER_IDS: '42,77', COVERAGE_START: start, COVERAGE_END: '2026-09-15',
};
test('the operator command uses separate read-only sources, full observation windows and only aggregate output', () => {
  const calls = [];
  const answers = [inputs.accounts, inputs.orders, inputs.sandboxCalls, inputs.publicCalls];
  assert.deepEqual(collect(start, end, env, (command, args, query) => {
    calls.push({ command, args, query });
    return answers.shift();
  }), result);
  const [cohort, ledger, sandbox, publicLog] = calls;
  for (const call of [cohort, ledger]) {
    assert.equal(call.command, 'psql');
    assert.match(call.query, /BEGIN READ ONLY/);
  }
  assert.ok(cohort.args.includes('service=prod'));
  assert.match(cohort.query, /LEFT JOIN public\.sandbox_agent_links l ON l\.user_id = u\.id/);
  assert.match(cohort.query, /u\.role = 'agent'/);
  assert.doesNotMatch(cohort.query, /email|public\.agents\b/);
  assert.match(cohort.query, /NOT EXISTS \(SELECT 1 FROM public\.sandbox_agent_owners\)/);
  assert.match(cohort.query, /GROUP BY u\.id/);
  assert.match(cohort.query, /42,77/);
  assert.match(cohort.query, /u\.id <> ALL/);
  assert.ok(ledger.args.includes('service=test'));
  assert.match(ledger.query, /CASE WHEN EXISTS \(SELECT 1 FROM public\.sandbox_agent_owners\)/);
  assert.match(ledger.query, /JOIN public\.sandbox_agent_owners USING \(agent_id\)/);
  assert.match(ledger.query, /state = 'completed'/);
  assert.match(ledger.query, /2026-09-15/);
  for (const call of [sandbox, publicLog]) {
    assert.equal(call.command, 'gcloud');
    assert.deepEqual(call.args.slice(0, 2), ['logging', 'read']);
    assert.match(call.args[2], /service_name="gateway"/);
    assert.match(call.args[2], /timestamp >= "2026-09-01T00:00:00Z"/);
    assert.ok(!call.args.some(arg => arg.startsWith('--limit')));
  }
  assert.ok(sandbox.args.includes('--project=pivota-sandbox'));
  assert.ok(publicLog.args.includes('--project=pivota-prod'));
  assert.match(sandbox.args[2], /2026-09-15T00:00:00Z/);
  assert.match(sandbox.args[2], /"mcp" OR "ucp_mcp"/);
  assert.match(publicLog.args[2], /2026-09-08T00:00:00Z/);
  assert.match(publicLog.args[2], /public_mcp/);
});

test('no aggregate on incomplete retention, absent exclusions or failed reads', () => {
  for (const extra of [{ COVERAGE_START: end }, { COVERAGE_END: end }, { QA_USER_IDS: '' },
    { QA_USER_IDS: 'a' }, { PROD_PGSERVICE: 'test' }, { SANDBOX_PROJECT: 'pivota-prod' }]) {
    assert.throws(() => collect(start, end, { ...env, ...extra }, () => { throw Error('unexpected'); }),
      /Incomplete or invalid/);
  }
  for (const source of ['accounts', 'orders', 'sandboxCalls', 'publicCalls']) {
    const missing = { ...inputs, [source]: null };
    const answers = [missing.accounts, missing.orders, missing.sandboxCalls, missing.publicCalls];
    assert.throws(() => collect(start, end, env, () => answers.shift()), /Incomplete or invalid/);
  }
  const run = spawnSync(process.execPath, ['scripts/sandbox-activation.mjs', start, end], {
    env: { ...env, PATH: '', PROD_PGSERVICE: 'secret-service' }, encoding: 'utf8',
  });
  assert.equal(run.status, 1);
  assert.equal(run.stdout, '');
  assert.doesNotMatch(run.stderr, /secret-service|42,77|agent_/);
});

// Optional offline PostgreSQL fixture. See docs/sandbox-activation.md. PGlite
// lives outside the project and is never loaded by the portal or the command.
if (process.env.VERIFY_ACTIVATION_SQL === 'true') {
  test('PostgreSQL selects the right cohort and completed sandbox rows and rejects swapped sources', async () => {
    const { PGlite } = createRequire(import.meta.url)('@electric-sql/pglite');
    const db = new PGlite();
    try {
      await db.exec(`
        CREATE TABLE users(id integer PRIMARY KEY, email text, role text, created_at timestamptz);
        CREATE TABLE agents(owner_email text);
        CREATE TABLE sandbox_agent_links(user_id integer, sandbox_agent_id text, created_at timestamptz, unlinked_at timestamptz);
        CREATE TABLE sandbox_agent_owners(agent_id text PRIMARY KEY);
        CREATE TABLE reap_agentic_purchases(agent_id text, state text, state_entered_at timestamptz);
        INSERT INTO users VALUES
          (1, 'one', 'agent', '${at(0)}'), (2, 'two', 'agent', '${at(0)}'),
          (3, 'three', 'merchant', '${at(0)}'), (4, 'end', 'agent', '${at(168)}'),
          (5, 'orphan', 'agent', '${at(0)}'), (42, 'qa', 'agent', '${at(0)}');
        INSERT INTO agents VALUES ('ONE'), ('one'), ('two'), ('three'), ('end'), ('qa');
        INSERT INTO sandbox_agent_links VALUES
          (1, '${id(1)}', '${at(1)}', NULL), (1, '${id(2)}', '${at(2)}', NULL);
        INSERT INTO reap_agentic_purchases VALUES
          ('${id(1)}', 'completed', '${at(3)}'), ('${id(1)}', 'expired', '${at(4)}'),
          ('${id(2)}', 'completed', '${at(3)}'), ('${id(1)}', 'completed', '${at(336)}');
      `);
      const sql = [];
      const answers = [inputs.accounts, inputs.orders, inputs.sandboxCalls, inputs.publicCalls];
      collect(start, end, env, (command, args, input) => {
        if (command === 'psql') {
          // PGlite understands SQL but not psql's three variable directives.
          let statement = input.slice(input.indexOf('BEGIN'));
          for (const [, name, value] of input.matchAll(/\\set (\w+) (.*)\n/g)) {
            statement = statement.replaceAll(":'" + name + "'", name === 'qa' ? value : "'" + value + "'");
          }
          sql.push(statement);
        }
        return answers.shift();
      });
      async function run(statement) {
        const results = await db.exec(statement);
        return Object.values(results.find(r => r.rows.length).rows[0])[0];
      }
      const accounts = await run(sql[0]);
      // Keep both the unlinked developer and the signup without an app.
      assert.deepEqual(accounts.map(account => account.links.length).sort(), [0, 0, 2]);
      assert.equal(await run(sql[1]), null);
      await db.exec(`INSERT INTO sandbox_agent_owners VALUES ('${id(1)}')`);
      assert.equal(await run(sql[0]), null);
      const orders = await run(sql[1]);
      assert.equal(orders.length, 1);
      assert.deepEqual(activation({ ...inputs, accounts, orders }), { ...result, newAccounts: 3 });
    } finally {
      await db.close();
    }
  });
}
