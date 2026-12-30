import { getPublicApiBaseUrl } from './config';
import { legalName } from './partner-terms-markdown';

// GET /agents/{agent_id}/go-live (pivota-backend routes/agent_go_live.py): where the agent stands on live
// purchases. The page only reads it; the backend's periodic check fills it and approves the agent itself once every
// required check passes (no hand review). A live agent starts with daily limits that lift after enough completed purchases.

export type GoLiveStatus = 'not_ready' | 'live' | 'paused';
export type GoLiveCheckName =
  | 'agent_active_key' | 'issuer_registered' | 'sandbox_issuer' | 'sandbox_purchase_completed'
  | 'owner_terms_accepted';
export type GoLiveFix = 'api_keys' | 'buyer_identity' | 'sandbox' | 'partner_terms';
export type GoLiveCheck = {
  name: GoLiveCheckName;
  passed: boolean;
  waived?: true;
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
  'terms_placeholder', 'terms_not_accepted', 'no_owner',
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
    const { name, passed, reason, fix, waived, checked_at: at } = row as Record<string, unknown>;
    check(name === CHECKS[i] && typeof passed === 'boolean' && typeof reason === 'string' && REASONS.has(reason));
    check(passed === (reason === 'ok'));
    check(typeof fix === 'string' && FIXES.has(fix as GoLiveFix) && timestamp(at));
    const result: GoLiveCheck = { name: name as GoLiveCheckName, passed, reason, fix: fix as GoLiveFix, checked_at: at };
    if (waived !== undefined) {
      check(waived === true && (name === 'sandbox_issuer' || name === 'sandbox_purchase_completed') &&
        fix === 'sandbox' && !passed && reason === 'not_checked_yet' && at === null);
      result.waived = true;
    }
    return result;
  });
  check(rows[2].waived === rows[3].waived);
  const limits = parseLimits(starter_limits);
  check(limits === null || status === 'live');
  return { status: status as GoLiveStatus, checked_at, next_check_within_minutes, checks: rows, starter_limits: limits };
}

const AGENT_ID = /^[A-Za-z0-9_][A-Za-z0-9_.:-]{0,49}$/;

async function call(agentId: string, token: string, path: '' | '/terms', body?: object): Promise<Response> {
  if (!token || !AGENT_ID.test(agentId)) throw new GoLiveError(401, 'log_in_again');
  let response: Response;
  try {
    response = await fetch(`${getPublicApiBaseUrl()}/agents/${encodeURIComponent(agentId)}/go-live${path}`, {
      redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(30_000),
      ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    });
  } catch {
    throw new GoLiveError(0, 'unavailable');
  }
  if (response.status === 401) throw new GoLiveError(401, 'log_in_again');
  if (response.status === 403) throw new GoLiveError(403, 'not_owner');
  if (response.status === 404) throw new GoLiveError(404, 'disabled');
  if (response.status === 409) throw new GoLiveError(409, 'terms_changed');
  if (response.status === 422) throw new GoLiveError(422, 'invalid_acceptance');
  if (!response.ok) throw new GoLiveError(response.status, 'unavailable');
  return response;
}

export async function fetchGoLive(agentId: string, token: string): Promise<GoLive> {
  const response = await call(agentId, token, '');
  return parseGoLive(await response.json().catch(() => null));
}

// GET/POST /agents/{agent_id}/go-live/terms: the partner terms in force, shown on the page in full (no outside link).
// Accepting sends back exactly the version and text hash the page showed; the backend refuses any other (409).
export type PartnerTerms = {
  terms_version: string;
  text: string;
  text_sha256: string;
  placeholder: boolean;
  accepted_at: string | null;
  // The business the current version was accepted for (as the owner typed it), or null.
  business_legal_name: string | null;
  can_accept: boolean;
};

const VERSION = /^[A-Za-z0-9._-]{1,64}$/;
const SHA256 = /^[0-9a-f]{64}$/;

function termsText(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 100_000;
}

export function parsePartnerTerms(data: unknown): PartnerTerms {
  check(data && typeof data === 'object' && !Array.isArray(data));
  const {
    terms_version, text, text_sha256, placeholder, accepted_at, business_legal_name, can_accept,
  } = data as Record<string, unknown>;
  check(typeof terms_version === 'string' && VERSION.test(terms_version));
  check(termsText(text));
  check(typeof text_sha256 === 'string' && SHA256.test(text_sha256));
  check(typeof placeholder === 'boolean' && typeof can_accept === 'boolean' && timestamp(accepted_at));
  check(business_legal_name === null ||
    (typeof business_legal_name === 'string' && business_legal_name.length > 0 && business_legal_name.length <= 200));
  check((business_legal_name === null) === (accepted_at === null));
  return { terms_version, text, text_sha256, placeholder, accepted_at, business_legal_name, can_accept };
}

export async function fetchPartnerTerms(agentId: string, token: string): Promise<PartnerTerms> {
  const response = await call(agentId, token, '/terms');
  return parsePartnerTerms(await response.json().catch(() => null));
}

// The owner ticked "I am authorized to bind <name> and agree on its behalf to the Pivota Partner Terms, version <v>."
// for the business legal name they typed: both go with the version and hash that were shown.
export async function acceptPartnerTerms(
  agentId: string, token: string, shown: PartnerTerms, businessLegalName: string,
): Promise<PartnerTerms> {
  const name = legalName(businessLegalName);
  if (name === null) throw new GoLiveError(422, 'invalid_acceptance');
  const response = await call(agentId, token, '/terms', {
    terms_version: shown.terms_version, text_sha256: shown.text_sha256, business_legal_name: name, authorized: true,
  });
  return parsePartnerTerms(await response.json().catch(() => null));
}

// GET /partner-terms/{version}: the public, immutable copy of a published version (no login, nothing about any
// agent). The page shows it only when the text's own SHA-256, computed here, is the one the backend states.
export type PublishedTerms = { version: string; text: string; sha256: string };

async function digest(text: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

export async function parsePublishedTerms(data: unknown, version: string): Promise<PublishedTerms> {
  check(data && typeof data === 'object' && !Array.isArray(data));
  const { version: got, text, sha256 } = data as Record<string, unknown>;
  check(got === version && termsText(text) && typeof sha256 === 'string' && SHA256.test(sha256));
  check(await digest(text) === sha256);
  return { version, text, sha256 };
}

export async function fetchPublishedTerms(version: string): Promise<PublishedTerms> {
  if (!VERSION.test(version) || version.startsWith('placeholder-')) throw new GoLiveError(404, 'not_found');
  let response: Response;
  try {
    response = await fetch(`${getPublicApiBaseUrl()}/partner-terms/${encodeURIComponent(version)}`, {
      redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new GoLiveError(0, 'unavailable');
  }
  if (response.status === 404) throw new GoLiveError(404, 'not_found');
  if (!response.ok) throw new GoLiveError(response.status, 'unavailable');
  return parsePublishedTerms(await response.json().catch(() => null), version);
}
