# Measure developer activation in seven days

Use `scripts/sandbox-activation.mjs` from a trusted reporting workstation. It produces one aggregate JSON object for the marketing discovery report and runs outside Next.js. No browser instrumentation is required. A partner can search from the portal, a terminal or another MCP client.

## Run a mature cohort

Use Node 22+, `psql` and `gcloud`. Configure two separate read-only libpq service profiles outside the checkout. Grant access to the selected columns below and to Cloud Logging for the production and sandbox gateway services. Keep credentials and QA exclusions in the private operator environment. No live data belongs in a PR or a client bundle.

1. Choose a UTC signup interval, inclusive start and exclusive end. Wait seven full days past the end and allow for log ingestion.
2. Verify the gateway log views cover both intervals, including the extra week for sandbox. Check retention, exclusions, sampling, identity fields, ledger and link history. Set `COVERAGE_START` and `COVERAGE_END` to the verified common UTC coverage, with an exclusive end. These are operator assertions. A partial log gap can look like a week with no activity.
3. Set `QA_USER_IDS` to the comma-separated production user IDs reserved for staff, QA and automation. Explicitly set it to `none` only for a cohort with no such accounts. Use dedicated test accounts. Calls made manually under a partner’s real credentials cannot be distinguished.
4. Run the command with the dates below replaced by the cohort you verified. The default gateway projects are `pivota-prod` and `pivota-sandbox`. If the sandbox project has a suffix, set `SANDBOX_PROJECT` to its deployed ID.

```sh
export PROD_PGSERVICE=portal_reporting SANDBOX_PGSERVICE=sandbox_reporting
export COVERAGE_START=2026-12-01 COVERAGE_END=2026-12-15
# QA_USER_IDS must already be set in the reporting environment.
node scripts/sandbox-activation.mjs 2026-12-01 2026-12-08
```

The command queries PostgreSQL in read-only transactions and uses `gcloud logging read` with explicit time windows and no row limit. It holds source data only in memory. Forward stdout only on success. This example output uses synthetic data.

```json
{"start":"2026-12-01","end":"2026-12-08","newAccounts":8,"searched":5,"activated":2,"anonymousSearches":42}
```

The activation rate here is 2 of 8, or 25%. A week with no new accounts has no activation rate. A failed read, empty log stream, invalid coverage, switched database profile, timeout or buffer overflow exits nonzero. Investigate before reporting. A missing report stays unavailable. Never replace it with zeros.

## Automated weekly export

The [marketing reporting runner](https://github.com/pengxu9-rgb/pivota-marketing/blob/main/docs/partner-report.md) can call this command in a trusted local checkout with the same read-only profiles, coverage dates and QA exclusions described above. Run it once per signup week. The argument is the first UTC signup date, even when collecting a missed week later.

```sh
node scripts/sandbox-activation.mjs --week 2026-12-27
```

This example covers signups from 27 December through 2 January, with an exclusive end of 3 January 2027. It requires verified coverage through the start of 10 January UTC, plus time for log ingestion. The command reads only the requested week and its observation window. On success stdout contains one flat JSON object with all weekly fields plus `linked` and `activated24h`. The original two-date command keeps its older field set.

Save only a successful export as `2026-12-27/developer.json` in the private report directory. Keep completed snapshots unchanged. If a source is unavailable, retry the same date after restoring coverage. Never advance the coverage assertion solely because the clock advanced.

## Compare a baseline with weeks two and four

Use the same profiles, QA exclusions and coverage checks as above. Each checkpoint measures a different seven-day signup cohort. Give even the last signup 168 hours of observation. For example, a 2 November baseline yields this schedule.

| Cohort | First signup day (UTC) | Exclusive end | Earliest export (UTC) |
| --- | --- | --- | --- |
| Baseline | 2026-11-02 | 2026-11-09 | 2026-11-16 |
| Week two | 2026-11-16 | 2026-11-23 | 2026-11-30 |
| Week four | 2026-11-30 | 2026-12-07 | 2026-12-14 |

After verifying coverage for every mature week, save the aggregate in a fresh private directory outside the checkout. Replace the example dates with the verified range.

```sh
set -eu
umask 077
INPUT=$(mktemp -d)
export COVERAGE_START=2026-11-02 COVERAGE_END=2026-12-14
node scripts/sandbox-activation.mjs --checkpoints 2026-11-02 > "$INPUT/developer.tmp" &&
  mv "$INPUT/developer.tmp" "$INPUT/developer-checkpoints.json"
```

Use `developer-checkpoints.json` with the [marketing comparison report](https://github.com/pengxu9-rgb/pivota-marketing/blob/main/docs/partner-report.md). Its `baseline` is the first signup date. The `cohorts` array contains one to three weekly aggregates in date order. Future and immature cohorts are omitted. An immature baseline or any missing source for a mature cohort fails the entire export. The original two-date command still returns the same flat weekly JSON.

Freeze a snapshot when each cohort matures. Older logs may expire before the full 42 days have elapsed. For individual weeks, use `--week` with the first signup date. Keep the collection time with each snapshot. Use one source per observation in the marketing report.

## What each count means

- **newAccounts** counts production `users` created during the week who still have the `agent` role. A left join on `sandbox_agent_links.user_id` keeps developers without an app or sandbox. A developer with multiple apps counts once. Deletions and role changes can affect historical counts.
- **linked** (`--week` and `--checkpoints`) counts accounts with at least one sandbox link active for any part of the first 168 hours. Compare this count with **searched** to see how many linked accounts did not reach a successful search.
- **searched** counts accounts with at least one authenticated sandbox `search_catalog` response with a product in the primary list or separate Shopify list. Match the gateway’s resolved `caller_agent_id` to the sandbox agent while linked. Require HTTP 200, an OK tool outcome and no upstream failure. Exclude OAuth calls, first-party calls, loopback requests and marked synthetic traffic. Empty responses and offline previews do not qualify.
- **activated** counts those accounts with a strictly later completed order on that same linked sandbox agent, before unlinking or 168 hours after signup, whichever comes first. Match `reap_agentic_purchases.state = 'completed'` and `state_entered_at` to `sandbox_agent_owners`. Only sandbox provisioning writes the latter. Removed owners or deleted history can undercount activity.
- **activated24h** (`--week` and `--checkpoints`) counts the subset of **activated** that completed the sequence strictly before 24 hours from signup. Divide by **newAccounts** to compare first-day and seven-day activation rates.
- **anonymousSearches** counts successful public MCP search calls in the signup week, without a user join. This is request volume, including any unmarked automated requests. It cannot identify unique developers, referrals or partner accounts.

Backend sources include [registration](https://github.com/pengxu9-rgb/pivota-backend/blob/main/routes/agent_account.py), [link history](https://github.com/pengxu9-rgb/pivota-backend/blob/main/db/migrations/313_sandbox_agent_links.sql), [sandbox ownership](https://github.com/pengxu9-rgb/pivota-backend/blob/main/db/migrations/312_sandbox_provision_tables.sql) and [purchase readiness](https://github.com/pengxu9-rgb/pivota-backend/blob/main/db/sandbox_provision_store.py). The [gateway outcome log](https://github.com/pengxu9-rgb/PIVOTA-Agent/blob/main/docs/runbooks/mcp_tool_outcome_monitoring.md) records one completion line per tool call. The report uses the native and UCP sandbox paths and the separate production public path.

## Repeat the checks locally

The `sandbox*.test.mjs` CI suite checks the aggregate, query scope, command arguments, missing data and error handling with synthetic records. To execute the SQL itself against an in-memory PostgreSQL fixture, use an isolated package directory. No database profiles, gateway credentials or live records are needed.

```sh
scratch=$(mktemp -d)
npm install --prefix "$scratch" --no-save --ignore-scripts --no-audit --no-fund @electric-sql/pglite@0.3.14
NODE_PATH="$scratch/node_modules" VERIFY_ACTIVATION_SQL=true node --test tests/sandbox-activation.test.mjs
```
