import { getPublicApiBaseUrl } from './config';

export type SandboxSetup =
  | { set_up: false; sandbox_agent_id: null }
  | { set_up: true; sandbox_agent_id: string };

export type SandboxCreated = { sandbox_agent_id: string } & (
  | { result: 'created'; key_id: number; key: string; prefix: string }
  | { result: 'already_done'; key_id: number; key: null; prefix: null }
  | { result: 'already_set_up'; key_id: null; key: null; prefix: null }
);

export type SandboxKey = {
  key_id: number;
  prefix: string;
  status: 'active' | 'revoked';
  created_at: string | null;
  last_used: string | null;
};
export type SandboxKeyList = { keys: SandboxKey[]; max_active_keys: number };
export type SandboxReadiness = { issuer_registered: boolean; test_purchase_completed: boolean };
export type SandboxIssuer = {
  issuer: string;
  jwks_uri: string;
  audience: string;
  algs?: string[];
  authorized_party?: string;
  required_scopes?: string[];
};

export class SandboxError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string) {
    super(code);
    this.name = 'SandboxError';
    this.status = status;
    this.code = code;
  }
}

// Only expose known refusal codes. Raw server messages and transport errors can contain secrets.
const refusalCodes = new Set([
  'too_many_agents', 'too_many_keys', 'issuer_taken', 'idempotency_key_reused',
  'issuer_not_found', 'key_not_found', 'not_set_up', 'not_owner', 'not_link_owner',
  'setup_conflict', 'sandbox_agent_taken', 'slow_down', 'too_large', 'log_in_again',
  'sandbox_unavailable', 'sandbox_error', 'jwks_unreachable', 'invalid_request',
  'invalid_issuer', 'invalid_jwks_uri', 'invalid_audience', 'invalid_algs',
  'invalid_authorized_party', 'invalid_required_scopes',
]);

function check(valid: unknown): asserts valid {
  if (!valid) throw new SandboxError(502, 'bad_response');
}

function positiveId(id: unknown): id is number {
  return typeof id === 'number' && Number.isSafeInteger(id) && id > 0;
}

function sandboxId(id: unknown): id is string {
  return typeof id === 'string' && /^agent_[0-9a-f]{16}$/.test(id);
}

function isPrefix(text: unknown): text is string {
  return typeof text === 'string' && /^ak_test_[0-9a-f]{1,12}$/.test(text);
}

// A repeated setup or key request cannot recover the first secret.
function creation(data: Record<string, unknown>): SandboxCreated {
  const { result, sandbox_agent_id, key_id, key, prefix } = data;
  check(sandboxId(sandbox_agent_id));
  if (result === 'already_set_up') {
    check(key_id === null && key === null && prefix === null);
    return { result, sandbox_agent_id, key_id, key, prefix };
  }
  check(positiveId(key_id));
  if (result === 'already_done') {
    check(key === null && prefix === null);
    return { result, sandbox_agent_id, key_id, key, prefix };
  }
  check(result === 'created' && typeof key === 'string' && /^ak_test_[0-9a-f]{64}$/.test(key));
  check(isPrefix(prefix) && key.startsWith(prefix));
  return { result, sandbox_agent_id, key_id, key, prefix };
}

export function createSandboxApi(agentId: string, token: string) {
  const root = `${getPublicApiBaseUrl()}/agents/me/sandbox/${encodeURIComponent(agentId)}`;

  async function request(path = '', method = 'GET', body?: object): Promise<Record<string, unknown>> {
    if (!token || !/^[A-Za-z0-9_][A-Za-z0-9_.:-]{0,49}$/.test(agentId)) {
      throw new SandboxError(401, 'log_in_again');
    }
    let response: Response;
    try {
      response = await fetch(root + path, {
        method, redirect: 'error', credentials: 'omit', cache: 'no-store',
        signal: AbortSignal.timeout(30_000),
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new SandboxError(0, 'sandbox_unavailable');
    }
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const code = data?.detail?.error;
      if (refusalCodes.has(code)) throw new SandboxError(response.status, code);
      if (response.status === 404) throw new SandboxError(404, 'disabled');
      if (response.status === 401) throw new SandboxError(401, 'log_in_again');
      throw new SandboxError(response.status, 'sandbox_error');
    }
    check(data && typeof data === 'object' && !Array.isArray(data));
    return data;
  }

  return {
    async getSetup(): Promise<SandboxSetup> {
      const { set_up, sandbox_agent_id } = await request();
      if (set_up === false && sandbox_agent_id === null) return { set_up, sandbox_agent_id };
      check(set_up === true && sandboxId(sandbox_agent_id));
      return { set_up, sandbox_agent_id };
    },
    async setup() {
      return creation(await request('/setup', 'POST'));
    },
    async listKeys(): Promise<SandboxKeyList> {
      const { keys, max_active_keys } = await request('/keys');
      check(Array.isArray(keys) && positiveId(max_active_keys));
      const rows = keys.map((row): SandboxKey => {
        check(row && positiveId(row.key_id) && isPrefix(row.prefix));
        const { key_id, prefix, status, created_at, last_used } = row;
        check(status === 'active' || status === 'revoked');
        check((created_at === null || typeof created_at === 'string') &&
          (last_used === null || typeof last_used === 'string'));
        return { key_id, prefix, status, created_at, last_used };
      });
      return { keys: rows, max_active_keys };
    },
    async createKey(idempotencyKey: string = crypto.randomUUID()) {
      return creation(await request('/keys', 'POST', { idempotency_key: idempotencyKey }));
    },
    async revokeKey(id: number) {
      if (!positiveId(id)) throw new SandboxError(422, 'invalid_request');
      const { result, key_id } = await request(`/keys/${id}`, 'DELETE');
      check(result === 'revoked' && key_id === id);
      return { result, key_id } as const;
    },
    async putIssuer(input: SandboxIssuer) {
      const { result, issuer_id } = await request('/issuers', 'PUT', input);
      check(result === 'registered' && positiveId(issuer_id));
      return { result, issuer_id } as const;
    },
    async deleteIssuer(id: number) {
      if (!positiveId(id)) throw new SandboxError(422, 'invalid_request');
      const { result, issuer_id } = await request(`/issuers/${id}`, 'DELETE');
      check(result === 'removed' && (issuer_id === undefined || issuer_id === id));
      return { result, issuer_id: id } as const;
    },
    async readiness(): Promise<SandboxReadiness> {
      const { issuer_registered, test_purchase_completed } = await request('/readiness');
      check(typeof issuer_registered === 'boolean' && typeof test_purchase_completed === 'boolean');
      return { issuer_registered, test_purchase_completed };
    },
  };
}

export type SandboxApi = ReturnType<typeof createSandboxApi>;
