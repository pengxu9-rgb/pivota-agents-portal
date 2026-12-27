// Operator-only. Read the existing gateway and ledger records in memory. No
// browser events, API calls, stored extracts, or account identifiers in stdout.
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const DAY = 24 * 60 * 60 * 1000;
const WEEK = 7 * DAY;
const ns = milliseconds => BigInt(milliseconds) * 1_000_000n;
const DAY_NS = ns(DAY);
const WEEK_NS = ns(WEEK);
const check = ok => { if (!ok) throw new Error('Incomplete or invalid activation data'); };

function day(value) {
  const ms = Date.parse(value);
  check(Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value && !value.startsWith('0000'));
  return ms;
}

// Keep PostgreSQL microseconds and Cloud Logging nanoseconds until after
// attribution. Date.parse alone makes different events in one ms look equal.
function instant(value) {
  check(typeof value === 'string');
  const parts = /^(\d{4}-\d\d-\d\d)T([01]\d|2[0-3]):([0-5]\d):([0-5]\d)(?:\.(\d{1,9}))?(Z|[+-]\d\d:\d\d)$/.exec(value);
  check(parts);
  const [, date, hour, minute, second, fraction = '', zone] = parts;
  day(date);
  const ms = Date.parse(date + 'T' + hour + ':' + minute + ':' + second + zone);
  check(Number.isFinite(ms));
  return ns(ms) + BigInt(fraction.padEnd(9, '0'));
}

function sandboxId(id) {
  check(typeof id === 'string' && /^agent_[0-9a-f]{16}$/.test(id));
  return id;
}

function searches(rows, from, until, anonymous) {
  // Zero rows can also mean that a service name, filter or logging policy
  // has changed. Do not publish a false zero for a quiet or missing stream.
  check(rows.length > 0);
  const times = new Map();
  const seen = new Set();
  for (const { timestamp, insertId, jsonPayload: call } of rows) {
    const at = instant(timestamp);
    check(at >= from && at < until && typeof insertId === 'string' && insertId.length > 0);
    check(call?.msg === 'mcp tools/call complete' && call.tool === 'search_catalog');
    check(anonymous ? call.door === 'public_mcp' : ['mcp', 'ucp_mcp'].includes(call.door));
    check(typeof call.tier === 'string' && typeof call.outcome === 'string' &&
      typeof call.is_error === 'boolean' && Number.isInteger(call.status));
    // OAuth authenticates a buyer without a sandbox agent identity.
    if (call.tier !== (anonymous ? 'public' : 'authenticated') ||
        (!anonymous && call.caller_auth_mode === 'mcp_oauth') ||
        call.synthetic || call.synthetic_classified || call.synthetic_listed_invalid ||
        call.caller_loopback || call.status !== 200 || call.outcome !== 'ok' ||
        call.is_error !== false || call.upstream_status ||
        ![call.result_count, call.shopify_result_count].some(n => Number.isInteger(n) && n > 0)) continue;
    const key = timestamp + '/' + insertId;
    if (seen.has(key)) continue;
    seen.add(key);
    if (!anonymous) {
      const id = call.caller_agent_id;
      check(typeof id === 'string' && id.length > 0);
      if (!times.has(id)) times.set(id, []);
      times.get(id).push(at);
    }
  }
  return { times, count: seen.size };
}

export function activation({ start, end, accounts, orders, sandboxCalls, publicCalls }, { details = false } = {}) {
  const from = ns(day(start));
  const until = ns(day(end));
  check(from < until && until + WEEK_NS <= ns(Date.now()));
  check([accounts, orders, sandboxCalls, publicCalls].every(Array.isArray));
  const { times } = searches(sandboxCalls, from, until + WEEK_NS, false);
  const { count: anonymousSearches } = searches(publicCalls, from, until, true);
  const completed = new Map();
  for (const { agent, at } of orders) {
    if (!completed.has(agent)) completed.set(agent, []);
    const when = instant(at);
    check(typeof agent === 'string' && when >= from && when < until + WEEK_NS);
    completed.get(agent).push(when);
  }

  let linked = 0;
  let searched = 0;
  let activated = 0;
  let activated24h = 0;
  const agents = new Set();
  for (const { signup, links } of accounts) {
    const joined = instant(signup);
    check(joined >= from && joined < until && Array.isArray(links));
    let hasLink = false;
    let found = false;
    const cutoff = joined + WEEK_NS;
    let completedAt = cutoff;
    for (const { agent, linkedAt, unlinkedAt } of links) {
      check(!agents.has(sandboxId(agent)));
      agents.add(agent);
      const link = instant(linkedAt);
      const unlink = unlinkedAt === null ? cutoff : instant(unlinkedAt);
      const after = link > joined ? link : joined;
      const before = unlink < cutoff ? unlink : cutoff;
      if (after >= before) continue;
      hasLink = true;
      // Each order must follow a successful search on the very same sandbox
      // agent while its link was valid, even if the account has several apps.
      const first = (times.get(agent) ?? []).reduce((min, t) => t >= after && t < min ? t : min, before);
      if (first === before) continue;
      found = true;
      for (const t of completed.get(agent) ?? []) {
        if (t > first && t < before && t < completedAt) completedAt = t;
      }
    }
    if (hasLink) linked++;
    if (found) searched++;
    if (completedAt < cutoff) activated++;
    if (completedAt < joined + DAY_NS) activated24h++;
  }
  const weekly = { start, end, newAccounts: accounts.length, searched, activated, anonymousSearches };
  return details ? { ...weekly, linked, activated24h } : weekly;
}

const accountsSql = `
  SELECT u.created_at AS signup, COALESCE(json_agg(json_build_object(
    'agent', l.sandbox_agent_id, 'linkedAt', l.created_at, 'unlinkedAt', l.unlinked_at
  )) FILTER (WHERE l.sandbox_agent_id IS NOT NULL), '[]') AS links
  FROM public.users u LEFT JOIN public.sandbox_agent_links l ON l.user_id = u.id
  WHERE u.role = 'agent' AND u.created_at >= :'start' AND u.created_at < :'end'
    AND u.id <> ALL (string_to_array(:'qa', ',')::integer[])
  GROUP BY u.id, u.created_at`;

const ordersSql = `
  SELECT agent_id AS agent, state_entered_at AS at
  FROM public.reap_agentic_purchases JOIN public.sandbox_agent_owners USING (agent_id)
  WHERE state = 'completed'
    AND state_entered_at >= :'start' AND state_entered_at < :'end'`;

function read(command, args, input) {
  return JSON.parse(execFileSync(command, args, {
    input, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    timeout: 120_000, stdio: ['pipe', 'pipe', 'pipe'],
  }));
}

export function collect(start, end, env, query = read, options) {
  const from = day(start);
  const until = day(end);
  const through = new Date(until + WEEK).toISOString().slice(0, 10);
  check(from < until && until + WEEK <= Date.now());
  // An explicit operator assertion is needed: a silent log retention gap
  // is otherwise indistinguishable from a cohort that did nothing.
  check(day(env.COVERAGE_START) <= from && day(env.COVERAGE_END) >= until + WEEK);
  check(env.QA_USER_IDS === 'none' || /^[1-9]\d*(,[1-9]\d*)*$/.test(env.QA_USER_IDS));
  const qa = env.QA_USER_IDS === 'none' ? '' : env.QA_USER_IDS;
  check(env.PROD_PGSERVICE !== env.SANDBOX_PGSERVICE);
  const sandboxProject = env.SANDBOX_PROJECT ?? 'pivota-sandbox';
  check(typeof sandboxProject === 'string' && /^[a-z][a-z0-9-]*$/.test(sandboxProject) &&
    sandboxProject.split('-').includes('sandbox'));

  function db(service, sql, stop) {
    check(typeof service === 'string' && /^[\w.-]+$/.test(service));
    // Migration 312 exists in both databases but only sandbox provision
    // writes owners. Reject empty sandbox and switched or aliased profiles.
    const identity = sql === ordersSql
      ? 'EXISTS (SELECT 1 FROM public.sandbox_agent_owners)'
      : 'NOT EXISTS (SELECT 1 FROM public.sandbox_agent_owners)';
    return query('psql', ['-XqAtw', '--set=ON_ERROR_STOP=1', 'service=' + service],
      `\\set start ${start}\n\\set end ${stop}\n\\set qa '${qa}'\n` +
      `BEGIN READ ONLY; SET LOCAL TIME ZONE 'UTC'; SET LOCAL statement_timeout = '30s';
       SELECT CASE WHEN ${identity} THEN (SELECT COALESCE(json_agg(rows), '[]') FROM (${sql}) rows) END;
       COMMIT;`);
  }
  function logs(project, stop, doors) {
    const filter = `resource.type="cloud_run_revision" AND resource.labels.service_name="gateway"
      AND timestamp >= "${start}T00:00:00Z" AND timestamp < "${stop}T00:00:00Z"
      AND jsonPayload.msg="mcp tools/call complete" AND jsonPayload.tool="search_catalog"
      AND jsonPayload.door=(${doors})`;
    return query('gcloud', ['logging', 'read', filter, '--project=' + project, '--quiet', '--format=json']);
  }
  return activation({
    start, end,
    accounts: db(env.PROD_PGSERVICE, accountsSql, end),
    orders: db(env.SANDBOX_PGSERVICE, ordersSql, through),
    sandboxCalls: logs(sandboxProject, through, '"mcp" OR "ucp_mcp"'),
    publicCalls: logs('pivota-prod', end, '"public_mcp"'),
  }, options);
}

const date = ms => new Date(ms).toISOString().slice(0, 10);

// A late weekly run must still read exactly one signup week. Other mature
// checkpoints may have different verified coverage or already be frozen.
export function weekly(start, env, query = read) {
  return collect(start, date(day(start) + WEEK), env, query, { details: true });
}

// Keep each signup week independent. No reads for future or immature cohorts,
// and no partial result if a required source for any mature cohort fails.
export function checkpoints(baseline, env, query = read) {
  const from = day(baseline);
  const now = Date.now();
  const cohorts = [];
  for (const offset of [0, 2, 4]) {
    const start = from + offset * WEEK;
    if (start + 2 * WEEK > now) break;
    cohorts.push(weekly(date(start), env, query));
  }
  check(cohorts.length > 0);
  return { baseline, cohorts };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    check(process.argv.length === 4);
    const [, , first, second] = process.argv;
    let result;
    if (first === '--week') result = weekly(second, process.env);
    else if (first === '--checkpoints') result = checkpoints(second, process.env);
    else result = collect(first, second, process.env);
    console.log(JSON.stringify(result));
  } catch {
    // Never print child stderr, query text, or any part of the source rows.
    if (['--week', '--checkpoints'].includes(process.argv[2])) {
      console.error('Use --week or --checkpoints with a YYYY-MM-DD start at least 14 full days old (UTC).');
    }
    console.error('Activation unavailable. Check UTC dates, coverage, exclusions and read access in docs/sandbox-activation.md.');
    process.exitCode = 1;
  }
}
