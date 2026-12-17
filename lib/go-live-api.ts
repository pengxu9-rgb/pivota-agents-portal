import { getPublicApiBaseUrl } from './config';

// GET /agents/{agent_id}/go-live (pivota-backend routes/agent_go_live.py): where the agent stands on live
// purchases. The page only reads it; the backend's periodic check fills it and approves the agent itself once every
// check passes (no hand review). A live agent starts with daily limits that lift after enough completed purchases.

export type GoLiveStatus = 'not_ready' | 'live' | 'paused';
export type GoLiveCheckName =
  | 'agent_active_key' | 'issuer_registered' | 'sandbox_issuer' | 'sandbox_purchase_completed'
  | 'owner_terms_accepted';
export type GoLiveFix = 'api_keys' | 'buyer_identity' | 'sandbox' | 'partner_terms';
export type GoLiveCheck = {
  name: GoLiveCheckName;
  passed: boolean;
  reason: string;
  fix: GoLiveFix;
  checked_at: string | null;
};
export type StarterLimits = {
  orders_per_day: number;
  spend_per_day_minor: Record<string, number>;
  lift_after_clean_orders: number;
};
export type GoLive = {
  status: GoLiveStatus;
  checked_at: string | null;
  next_check_within_minutes: number;
  checks: GoLiveCheck[];
  starter_limits: StarterLimits | null;
};

export class GoLiveError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string) {
    super(code);
    this.name = 'GoLiveError';
    this.status = status;
    this.code = code;
  }
}

const STATUSES = new Set<GoLiveStatus>(['not_ready', 'live', 'paused']);
const CHECKS: GoLiveCheckName[] = [
  'agent_active_key', 'issuer_registered', 'sandbox_issuer', 'sandbox_purchase_completed', 'owner_terms_accepted',
];
const FIXES = new Set<GoLiveFix>(['api_keys', 'buyer_identity', 'sandbox', 'partner_terms']);
// The backend's reason codes (migration 333's list) plus "not_checked_yet". Anything else is not shown.
const REASONS = new Set([
  'ok', 'not_checked_yet', 'agent_missing', 'agent_inactive', 'no_live_key', 'no_issuer', 'jwks_unreachable',
  'sandbox_not_set_up', 'no_sandbox_issuer', 'no_completed_purchase', 'sandbox_unavailable', 'check_failed',
  'terms_not_recorded',
]);

function check(valid: unknown): asserts valid {
  if (!valid) throw new GoLiveError(502, 'bad_response');
}

function timestamp(value: unknown): value is string | null {
  return value === null || (typeof value === 'string' && !Number.isNaN(Date.parse(value)));
}

function count(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function parseLimits(value: unknown): StarterLimits | null {
  if (value === null) return null;
  check(value && typeof value === 'object' && !Array.isArray(value));
  const { orders_per_day, spend_per_day_minor, lift_after_clean_orders } = value as Record<string, unknown>;
  check(count(orders_per_day) && count(lift_after_clean_orders));
  check(spend_per_day_minor && typeof spend_per_day_minor === 'object' && !Array.isArray(spend_per_day_minor));
  const spend = Object.entries(spend_per_day_minor as Record<string, unknown>);
  check(spend.length > 0 && spend.every(([code, minor]) => /^[A-Z]{3}$/.test(code) && count(minor)));
  return { orders_per_day, lift_after_clean_orders, spend_per_day_minor: Object.fromEntries(spend) as Record<string, number> };
}

export function parseGoLive(data: unknown): GoLive {
  check(data && typeof data === 'object' && !Array.isArray(data));
  const { status, checked_at, next_check_within_minutes, checks, starter_limits } = data as Record<string, unknown>;
  check(typeof status === 'string' && STATUSES.has(status as GoLiveStatus));
  check(timestamp(checked_at));
  check(typeof next_check_within_minutes === 'number' && Number.isInteger(next_check_within_minutes) &&
    next_check_within_minutes > 0 && next_check_within_minutes <= 1440);
  check(Array.isArray(checks) && checks.length === CHECKS.length);
  const rows = checks.map((row: unknown, i): GoLiveCheck => {
    check(row && typeof row === 'object');
    const { name, passed, reason, fix, checked_at: at } = row as Record<string, unknown>;
    check(name === CHECKS[i] && typeof passed === 'boolean' && typeof reason === 'string' && REASONS.has(reason));
    check(passed === (reason === 'ok'));
    check(typeof fix === 'string' && FIXES.has(fix as GoLiveFix) && timestamp(at));
    return { name: name as GoLiveCheckName, passed, reason, fix: fix as GoLiveFix, checked_at: at };
  });
  const limits = parseLimits(starter_limits);
  check(limits === null || status === 'live');
  return { status: status as GoLiveStatus, checked_at, next_check_within_minutes, checks: rows, starter_limits: limits };
}

export async function fetchGoLive(agentId: string, token: string): Promise<GoLive> {
  if (!token || !/^[A-Za-z0-9_][A-Za-z0-9_.:-]{0,49}$/.test(agentId)) throw new GoLiveError(401, 'log_in_again');
  let response: Response;
  try {
    response = await fetch(`${getPublicApiBaseUrl()}/agents/${encodeURIComponent(agentId)}/go-live`, {
      redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(30_000),
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new GoLiveError(0, 'unavailable');
  }
  if (response.status === 401) throw new GoLiveError(401, 'log_in_again');
  if (response.status === 403) throw new GoLiveError(403, 'not_owner');
  if (response.status === 404) throw new GoLiveError(404, 'disabled');
  if (!response.ok) throw new GoLiveError(response.status, 'unavailable');
  return parseGoLive(await response.json().catch(() => null));
}
