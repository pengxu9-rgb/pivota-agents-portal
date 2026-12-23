/**
 * [Phase 5.6] Agent Portal API Client
 * Connected to real backend APIs
 */

import axios, { AxiosInstance } from 'axios';
import { API_CONFIG } from './config';
import { logError } from './safe-log';
import { EXPIRED_SIGN_IN, isSessionOver } from './session-expiry';

class AgentApiClient {
  private client: AxiosInstance;

  constructor() {
    const baseURL = API_CONFIG.BASE_URL;

    console.log('[AgentApiClient] Initializing with public API URL:', baseURL);

    this.client = axios.create({
      baseURL,
      timeout: API_CONFIG.TIMEOUT,
      headers: {
        'Content-Type': 'application/json',
      },
    });

    // Local fixture backend for portal v2 screenshots. Both conditions are literal env
    // comparisons, so `next build` (NODE_ENV=production) drops this branch and the module.
    if (process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_PORTAL_FIXTURES === '1') {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      this.client.defaults.adapter = require('./fixtures/portal-v2').fixtureAdapter;
    }

    // Add auth token interceptor
    this.client.interceptors.request.use((config) => {
      const token = localStorage.getItem('agent_token');
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
      
      // Force HTTPS for all outbound requests.
      if (config.url) {
        config.url = config.url.replace(/^http:\/\//i, 'https://');
      }
      if (config.baseURL) {
        config.baseURL = config.baseURL.replace(/^http:\/\//i, 'https://');
      }
      
      // Build the full URL for logging
      const fullUrl = config.baseURL + (config.url || '');
      if (fullUrl.includes('http://')) {
        console.error('[AgentApiClient] ERROR: HTTP detected in URL:', fullUrl);
        config.baseURL = config.baseURL?.replace(/^http:\/\//i, 'https://');
        config.url = config.url?.replace(/^http:\/\//i, 'https://');
      }
      
      return config;
    });

    // Every page only checks that a session is stored, so an expired one is caught here.
    this.client.interceptors.response.use(undefined, (error) => {
      const { status, data } = error?.response ?? {};
      if (isSessionOver(status, data?.detail, error?.config?.headers?.Authorization, localStorage.getItem('agent_token'))) {
        // Only the session goes: the stored API key is shown once, and login() drops it for another agent.
        localStorage.removeItem('agent_token');
        window.location.replace(EXPIRED_SIGN_IN);
      }
      return Promise.reject(error);
    });
  }

  private getStoredUser() {
    if (typeof window === 'undefined') {
      return null;
    }

    const raw = localStorage.getItem('agent_user');
    if (!raw) {
      return null;
    }

    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  private getStoredAgentId() {
    if (typeof window === 'undefined') {
      return null;
    }

    return localStorage.getItem('agent_id');
  }

  private requireStoredAgentId() {
    const agentId = this.getStoredAgentId();
    if (!agentId) {
      throw this.createClientError('Sign in again to load orders.', 'AGENT_ID_MISSING');
    }
    return agentId;
  }

  private getStoredPrimaryApiKey() {
    if (typeof window === 'undefined') {
      return null;
    }

    return localStorage.getItem('agent_api_key');
  }

  private inferApiKeyEnvironment(value: string, record?: any): 'live' | 'test' | 'unknown' {
    const explicitEnvironment = String(
      record?.environment || record?.env || record?.key_environment || '',
    )
      .trim()
      .toLowerCase();

    if (explicitEnvironment === 'live' || explicitEnvironment === 'production') {
      return 'live';
    }

    if (explicitEnvironment === 'test' || explicitEnvironment === 'sandbox') {
      return 'test';
    }

    const probe = String(value || record?.key_prefix || record?.masked_key || '').toLowerCase();
    if (probe.includes('ak_live_')) {
      return 'live';
    }

    if (probe.includes('ak_test_')) {
      return 'test';
    }

    return 'unknown';
  }

  private isMaskedApiKeyValue(value: string, record?: any) {
    if (record?.masked === true || record?.is_masked === true || record?.partial === true) {
      return true;
    }

    return /[*•]/.test(value);
  }

  private createClientError(message: string, code: string) {
    const error = new Error(message) as Error & { code?: string };
    error.code = code;
    return error;
  }

  private isActiveApiKeyRecord(record: any) {
    return record?.status !== 'revoked';
  }

  private async resolveOperationalApiKey() {
    const storedKey = this.getStoredPrimaryApiKey();

    try {
      const keyState = await this.getApiKeys();
      const records = Array.isArray(keyState?.keys) ? keyState.keys : [];
      const hasPersistedActiveKey = records.some(
        (record: any) => this.isActiveApiKeyRecord(record) && record?.source === 'api',
      );

      if (hasPersistedActiveKey) {
        if (!storedKey) {
          throw this.createClientError(
            'Orders require an active API key in the current session.',
            'ACTIVE_API_KEY_REQUIRED',
          );
        }

        return {
          apiKey: storedKey,
          source: 'inventory',
          degraded: false,
        } as const;
      }

      if (storedKey) {
        return {
          apiKey: storedKey,
          source: 'session',
          degraded: true,
        } as const;
      }
    } catch (error: any) {
      if (storedKey) {
        return {
          apiKey: storedKey,
          source: 'session',
          degraded: true,
        } as const;
      }

      // ACTIVE_API_KEY_REQUIRED, or the key list itself failed to load: either way we cannot
      // claim the developer has no key, so surface the real error.
      throw error;
    }

    // Nothing on the server and nothing in this browser: the developer has not created a key yet.
    throw this.createClientError('No API key yet', 'NO_API_KEY');
  }

  private normalizeProfile(agent: any) {
    const storedUser = this.getStoredUser();
    const metadata = agent?.metadata && typeof agent.metadata === 'object' ? agent.metadata : {};

    return {
      ...(agent || {}),
      agent_name: agent?.agent_name || agent?.name || storedUser?.name || '',
      owner_email: agent?.owner_email || agent?.email || storedUser?.email || '',
      company: agent?.company || metadata.company || storedUser?.company || '',
      webhook_url: typeof agent?.webhook_url === 'string' ? agent.webhook_url : '',
      metadata,
    };
  }

  private normalizeApiKeyRecord(record: any, index: number) {
    const rawValue =
      record?.key ||
      record?.api_key ||
      record?.full_key ||
      record?.token ||
      record?.masked_key ||
      record?.key_preview ||
      record?.api_key_prefix ||
      '';

    const status =
      record?.status === 'revoked' || record?.is_active === false || record?.revoked_at
        ? 'revoked'
        : 'active';

    const masked = this.isMaskedApiKeyValue(rawValue, record);
    const partial =
      masked ||
      (!record?.key &&
        !record?.api_key &&
        !record?.full_key &&
        Boolean(rawValue));

    return {
      id: record?.id || record?.key_id || record?.api_key_id || `key_${index}`,
      name: record?.name || record?.label || record?.key_name || `API Key ${index + 1}`,
      key: rawValue,
      created_at: record?.created_at || record?.createdAt || null,
      last_used: record?.last_used || record?.last_used_at || record?.last_active || null,
      status,
      usage_count:
        Number(record?.usage_count ?? record?.request_count ?? record?.usage ?? 0) || 0,
      environment: this.inferApiKeyEnvironment(rawValue, record),
      masked,
      partial,
      source: 'api',
    };
  }

  private getSessionFallbackApiKey() {
    const storedKey = this.getStoredPrimaryApiKey();
    if (!storedKey) {
      return null;
    }

    return {
      id: 'session-primary',
      name: 'Primary API Key',
      key: storedKey,
      created_at: null,
      last_used: null,
      status: 'active' as const,
      usage_count: 0,
      environment: this.inferApiKeyEnvironment(storedKey),
      masked: false,
      partial: false,
      source: 'session' as const,
    };
  }

  // [Phase 5.6] Settlement APIs
  async getSettlements(agentId: string, status?: string) {
    const params = status ? { status } : {};
    const response = await this.client.get(`/agents/${agentId}/settlements`, { params });
    return response.data;
  }

  async getPendingSettlements(agentId: string) {
    const response = await this.client.get(`/agents/${agentId}/settlements/pending`);
    return response.data;
  }

  async calculateSettlement(agentId: string, days: number = 30) {
    const response = await this.client.post(`/agents/${agentId}/settlements/calculate`, null, {
      params: { days }
    });
    return response.data;
  }

  // [Phase 5.6] Integration APIs
  async getIntegrationOverview(agentId: string) {
    const response = await this.client.get(`/agents/${agentId}/integration/overview`);
    return response.data;
  }

  async getRoutingTrace(agentId: string, days: number = 30) {
    const response = await this.client.get(`/agents/${agentId}/integration/routing-trace`, {
      params: { days }
    });
    return response.data;
  }

  // [Phase 5.5] Revenue APIs
  async getRevenueExpectations(agentId: string) {
    const response = await this.client.get(`/agents/${agentId}/revenue/expectations`);
    return response.data;
  }

  async setRevenueExpectations(agentId: string, expectedRate: number, minRate: number) {
    const response = await this.client.put(
      `/agents/${agentId}/revenue/expectations`,
      null,
      { params: { expected_rate: expectedRate, min_acceptable_rate: minRate } }
    );
    return response.data;
  }

  // [Phase 6.2] Get agent details (including agent_type)
  async getAgentDetails(agentId: string) {
    const response = await this.client.get(`/agents/${agentId}`);
    return response.data;
  }

  async getRevenuePolicies(agentId: string) {
    const response = await this.client.get(`/agents/${agentId}/revenue/policies`);
    return response.data;
  }

  async getRevenueEarnings(agentId: string, days: number = 30, currency: string = 'USD') {
    const response = await this.client.get(`/agents/${agentId}/revenue/earnings`, {
      params: { days, currency }
    });
    return response.data;
  }

  // [Phase 5] Routing APIs
  async getRoutingHistory(agentId: string, days: number = 30, limit: number = 10) {
    const response = await this.client.get(`/agents/${agentId}/routing/history`, {
      params: { days, limit }
    });
    return response.data;
  }

  // [Phase 4] Protocol APIs
  async getProtocols(agentId: string) {
    // Browser: go through Next.js proxy to avoid redirect to HTTP
    if (typeof window !== 'undefined') {
      const token = localStorage.getItem('agent_token');
      const response = await fetch(`/api/agent/protocols/${agentId}`, {
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        cache: 'no-store',
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data?.detail || response.statusText);
      }

      return await response.json();
    }

    const response = await this.client.get(`/agents/${agentId}/protocols`);
    return response.data;
  }

  // [Phase 6] Integration Status API
  async getIntegrationStatus(agentId: string) {
    try {
      const response = await this.client.get(`/agents/${agentId}/integration/overview`);
      const data = response.data || {};
      const protocols = Array.isArray(data.protocols) ? data.protocols : [];

      return {
        api_connected: true,
        connected_merchants: Number(data?.routing?.unique_merchants ?? 0) || 0,
        active_protocols: protocols.filter((item: any) => item?.status === 'active').length,
        last_api_call: data?.last_updated || null,
        last_sync: data?.last_updated || null,
        raw: data,
      };
    } catch (error) {
      logError('[AgentApiClient] Failed to load integration overview:', error);
      throw error;
    }
  }

  // ========== REAL BACKEND APIS (Connected) ==========
  
  // Analytics - Dashboard
  async getMetricsSummary() {
    const response = await this.client.get('/agent/metrics/summary');
    return response.data;
  }

  async getSystemHealth() {
    const response = await this.client.get('/agent/metrics/health');
    return response.data;
  }

  async getAgentTimeline(hours: number = 24) {
    const response = await this.client.get('/agent/metrics/timeline', { params: { hours } });
    return response.data;
  }

  async getRecentActivity(limit: number = 5) {
    const response = await this.client.get('/agent/metrics/recent', { params: { limit } });
    return response.data;
  }

  async getConversionFunnel(days: number = 7) {
    const agentId = this.getStoredAgentId();
    if (!agentId) {
      throw new Error('Agent ID not found');
    }
    const response = await this.client.get(`/agents/${agentId}/funnel`, { params: { days } });
    return response.data;
  }

  async getUsageLogs(limit: number = 100) {
    const agentId = this.getStoredAgentId();
    if (!agentId) {
      throw new Error('Agent ID not found');
    }

    const response = await this.client.get(`/agents/${agentId}/usage`, {
      params: { limit },
    });
    return response.data;
  }

  async getAgentAnalytics(days: number = 30) {
    const agentId = this.getStoredAgentId();
    if (!agentId) {
      throw new Error('Agent ID not found');
    }

    const response = await this.client.get(`/agents/${agentId}/analytics`, {
      params: { days },
    });
    return response.data;
  }

  async getQueryAnalytics() {
    const agentId = this.getStoredAgentId();
    if (!agentId) {
      throw new Error('Agent ID not found');
    }

    const response = await this.client.get(`/agents/${agentId}/query-analytics`);
    return response.data;
  }

  /**
   * Order timeline, read with the portal session (GET /agents/{agent_id}/orders/events): the
   * browser never holds the agent's API key, so the key route failed for every developer.
   */
  async getOrderEvents(limit: number = 50, orderId?: string) {
    const agentId = this.requireStoredAgentId();

    const response = await this.client.get(`/agents/${encodeURIComponent(agentId)}/orders/events`, {
      params: {
        limit,
        ...(orderId ? { order_id: orderId } : {}),
      },
    });
    return response.data;
  }

  async getDeveloperEndpoints() {
    const response = await this.client.get('/agent/docs/endpoints');
    return response.data;
  }

  // ── Federated buyer identity (bring your own users) ────────────────────────
  async getIdentityIssuers() {
    const agentId = this.getStoredAgentId();
    if (!agentId) {
      throw new Error('Agent ID not found');
    }
    const response = await this.client.get(`/agents/${agentId}/identity-issuers`);
    return response.data;
  }

  async registerIdentityIssuer(payload: {
    issuer: string;
    jwks_uri: string;
    audience: string;
    algs?: string[];
    authorized_party?: string | null;
    required_scopes?: string[] | null;
  }) {
    const agentId = this.getStoredAgentId();
    if (!agentId) {
      throw new Error('Agent ID not found');
    }
    const response = await this.client.put(`/agents/${agentId}/identity-issuers`, payload);
    return response.data;
  }

  async disableIdentityIssuer(issuerId: number) {
    const agentId = this.getStoredAgentId();
    if (!agentId) {
      throw new Error('Agent ID not found');
    }
    const response = await this.client.delete(`/agents/${agentId}/identity-issuers/${issuerId}`);
    return response.data;
  }

  async getWebhookConfig() {
    const agentId = this.getStoredAgentId();
    if (!agentId) {
      throw new Error('Agent ID not found');
    }

    const response = await this.client.get(`/agents/${agentId}/webhooks/config`);
    return response.data;
  }

  async updateWebhookConfig(payload: {
    enabled: boolean;
    destination_url: string;
    subscribed_events: string[];
  }) {
    const agentId = this.getStoredAgentId();
    if (!agentId) {
      throw new Error('Agent ID not found');
    }

    const response = await this.client.put(`/agents/${agentId}/webhooks/config`, payload);
    return response.data;
  }

  async getWebhookEventsCatalog() {
    const agentId = this.getStoredAgentId();
    if (!agentId) {
      throw new Error('Agent ID not found');
    }

    const response = await this.client.get(`/agents/${agentId}/webhooks/events/catalog`);
    return response.data;
  }

  async sendWebhookTest() {
    const agentId = this.getStoredAgentId();
    if (!agentId) {
      throw new Error('Agent ID not found');
    }

    const response = await this.client.post(`/agents/${agentId}/webhooks/test`);
    return response.data;
  }

  async getWebhookDeliveries(limit: number = 25, status?: string) {
    const agentId = this.getStoredAgentId();
    if (!agentId) {
      throw new Error('Agent ID not found');
    }

    const response = await this.client.get(`/agents/${agentId}/webhooks/deliveries`, {
      params: {
        limit,
        ...(status ? { status } : {}),
      },
    });
    return response.data;
  }

  async retryWebhookDelivery(deliveryId: string) {
    const agentId = this.getStoredAgentId();
    if (!agentId) {
      throw new Error('Agent ID not found');
    }

    const response = await this.client.post(`/agents/${agentId}/webhooks/deliveries/${deliveryId}/retry`);
    return response.data;
  }

  /**
   * `auto` (default): the backend decides. A secret that was never shown is replaced at once;
   * otherwise the new one is pending for 24 h. `immediate`: the owning agent ends the current
   * secret now. That's the recovery when a secret was never received (staff tokens get 403;
   * a concurrent rotation gets 409). The response's `new_signing_secret` is shown once and must
   * never be logged or stored.
   */
  async rotateWebhookSigningSecret(activation: 'auto' | 'immediate' = 'auto') {
    const agentId = this.getStoredAgentId();
    if (!agentId) {
      throw new Error('Agent ID not found');
    }

    const response = await this.client.post(
      `/agents/${agentId}/webhooks/signing-secret/rotate`,
      undefined,
      activation === 'immediate' ? { params: { activation: 'immediate' } } : undefined,
    );
    return response.data;
  }

  // Auth
  async login(email: string, password: string) {
    try {
      // Call REAL backend login API
      const response = await this.client.post('/agent/account/login', { email, password });
      const data = response.data;
      
      // Store tokens - backend returns: {success, token, agent, api_key}
      if (data.success && data.token) {
        // Never carry the previous app's live credential into a new login.
        if (this.getStoredAgentId() !== data.agent.agent_id) localStorage.removeItem('agent_api_key');
        localStorage.setItem('agent_token', data.token);
        localStorage.setItem('agent_user', JSON.stringify(data.agent));
        localStorage.setItem('agent_id', data.agent.agent_id);
        if (data.api_key) {
          localStorage.setItem('agent_api_key', data.api_key);
        }
      }
      
      return data;
    } catch (error: any) {
      logError('❌ Login failed:', error);
      throw error;
    }
  }

  async register(payload: {
    email: string;
    password: string;
    agent_name: string;
    company?: string | null;
  }) {
    const response = await this.client.post('/agent/account/register', payload);
    return response.data;
  }

  logout() {
    localStorage.removeItem('agent_token');
    localStorage.removeItem('agent_user');
    localStorage.removeItem('agent_id');
    localStorage.removeItem('agent_api_key');
  }

  // ========== PLACEHOLDER APIS (Not Yet Implemented) ==========

  async getMerchantAuthorizations() {
    // Call real backend API
    try {
      const agentId = localStorage.getItem('agent_id');
      if (!agentId) {
        console.warn('No agent_id found in localStorage');
        return { merchants: [] };
      }
      const response = await this.client.get(`/agents/${agentId}/merchants`);
      return response.data;
    } catch (error) {
      logError('Failed to fetch merchant authorizations:', error);
      return { merchants: [] };
    }
  }

  async getActiveConnections() {
    // TODO: Implement when backend ready
    return { connections: [] };
  }

  /** The agent's orders, read with the portal session (GET /agents/{agent_id}/orders). */
  async getOrders(limit: number = 50, offset: number = 0) {
    const agentId = this.requireStoredAgentId();

    const response = await this.client.get(`/agents/${encodeURIComponent(agentId)}/orders`, {
      params: { limit, offset },
    });
    return response.data.orders || [];
  }

  async cancelOrder(orderId: string) {
    // Call real backend API - requires X-API-Key
    try {
      const { apiKey } = await this.resolveOperationalApiKey();
      const response = await this.client.post(`/agent/v1/orders/${orderId}/cancel`, {}, {
        headers: { 'X-API-Key': apiKey }
    });
    return response.data;
    } catch (error) {
      logError('Failed to cancel order:', error);
      throw error;
    }
  }

  async trackOrder(orderId: string) {
    // Call real backend API - requires X-API-Key
    try {
      const { apiKey } = await this.resolveOperationalApiKey();
      const response = await this.client.get(`/agent/v1/orders/${orderId}/track`, {
        headers: { 'X-API-Key': apiKey }
    });
    return response.data;
    } catch (error) {
      logError('Failed to track order:', error);
      throw error;
    }
  }

  async getApiKeys() {
    const fallbackKey = this.getSessionFallbackApiKey();

    try {
      const agentId = this.getStoredAgentId();
      if (!agentId) {
        return {
          status: 'success',
          keys: fallbackKey ? [fallbackKey] : [],
          degraded: Boolean(fallbackKey),
        };
      }

      const response = await this.client.get(`/agents/${agentId}/api-keys`);
      const data = response.data;

      const records = Array.isArray(data)
        ? data
        : Array.isArray(data?.keys)
          ? data.keys
          : Array.isArray(data?.api_keys)
            ? data.api_keys
            : Array.isArray(data?.data?.keys)
              ? data.data.keys
              : [];

      const normalized = records
        .map((record: any, index: number) => this.normalizeApiKeyRecord(record, index))
        .filter((record: any) => Boolean(record.key));

      if (normalized.length > 0) {
        return { status: 'success', keys: normalized, degraded: false };
      }

      return {
        status: 'success',
        keys: fallbackKey ? [fallbackKey] : [],
        degraded: Boolean(fallbackKey),
      };
    } catch (error: any) {
      console.error('[AgentApiClient] Failed to get API keys:', error?.response?.status, error?.message);
      throw error;
    }
  }

  async createApiKey(name: string = 'API Key', environment: 'live' | 'test' = 'live') {
    try {
      const agentId = localStorage.getItem('agent_id');
      if (!agentId) {
        throw new Error('Agent ID not found');
      }

      const response = await this.client.post(`/agents/${agentId}/api-keys`, {
        name,
        environment,
      });
      
      return response.data;
    } catch (error: any) {
      logError('[AgentApiClient] Failed to create API key:', error);
      throw error;
    }
  }

  async revokeApiKey(keyId: string) {
    try {
      const agentId = localStorage.getItem('agent_id');
      if (!agentId) {
        throw new Error('Agent ID not found');
      }

      const response = await this.client.delete(`/agents/${agentId}/api-keys/${keyId}`);
      return response.data;
    } catch (error: any) {
      logError('[AgentApiClient] Failed to revoke API key:', error);
      throw error;
    }
  }

  async getProfile() {
    const agentId = this.getStoredAgentId();
    const storedUser = this.getStoredUser();

    if (!agentId) {
      return {
        status: 'success',
        agent: storedUser
          ? this.normalizeProfile({
              agent_name: storedUser.name,
              owner_email: storedUser.email,
              company: storedUser.company,
              webhook_url: '',
            })
          : null,
      };
    }

    try {
      const response = await this.client.get(`/agents/${agentId}`);
      const payload = response.data;
      const normalized = this.normalizeProfile(payload?.agent || payload);

      return {
        status: payload?.status || 'success',
        agent: normalized,
      };
    } catch (error: any) {
      console.error('[AgentApiClient] Failed to load agent profile:', error?.response?.status, error?.message);
      throw error;
    }
  }

  async updateProfile(profile: { name: string; email: string; company: string }) {
    const agentId = this.getStoredAgentId();
    if (!agentId) {
      throw new Error('Agent ID not found');
    }

    const currentDetails = await this.getAgentDetails(agentId).catch(() => null);
    const currentAgent = currentDetails?.agent || {};
    const currentMetadata =
      currentAgent?.metadata && typeof currentAgent.metadata === 'object'
        ? currentAgent.metadata
        : {};

    const company = profile.company.trim();
    const metadata = {
      ...currentMetadata,
      company: company || null,
    };

    const payload = {
      agent_name: profile.name.trim() || null,
      metadata,
    };

    const response = await this.client.put(`/agents/${agentId}`, payload);
    const updatedAgent = this.normalizeProfile({
      ...currentAgent,
      ...payload,
      owner_email: currentAgent.owner_email || profile.email,
    });

    if (typeof window !== 'undefined') {
      localStorage.setItem(
        'agent_user',
        JSON.stringify({
          ...(this.getStoredUser() || {}),
          name: updatedAgent.agent_name,
          email: updatedAgent.owner_email,
          company: updatedAgent.company,
        }),
      );
    }

    return {
      ...(response.data || {}),
      status: response.data?.status || 'success',
      agent: updatedAgent,
    };
  }

  async changePassword(passwordData: { current_password: string; new_password: string }) {
    const response = await this.client.post('/api/auth/change-password', passwordData);
    return response.data;
  }

  async forgotPassword(email: string) {
    const response = await this.client.post('/api/auth/forgot-password', { email, portal: 'agent' });
    return response.data;
  }

  async resetPassword(token: string, newPassword: string) {
    const response = await this.client.post('/api/auth/reset-password', {
      token,
      new_password: newPassword,
    });
    return response.data;
  }

  async resetApiKey() {
    const agentId = this.getStoredAgentId();
    if (!agentId) {
      throw new Error('Agent ID not found');
    }

    const response = await this.client.post(`/agents/${agentId}/reset-api-key`);
    const data = response.data || {};
    const nextKey = data.new_api_key || data.api_key || data.key || null;

    if (nextKey && typeof window !== 'undefined') {
      localStorage.setItem('agent_api_key', nextKey);
    }

    return {
      ...data,
      status: data.status || 'success',
      new_api_key: nextKey,
    };
  }

  // ========== Helper Methods ==========

  private getEmptyMetricsSummary() {
    return {
      overview: {
        total_requests: 0,
        requests_last_hour: 0,
        requests_last_24h: 0,
        requests_last_7d: 0
      },
      performance: {
        success_rate_24h: 0,
        avg_response_time_ms: 0
      },
      orders: {
        total_orders: 0,
        total_paid_orders: 0,
        total_revenue: 0,
        count_last_24h: 0,
        revenue_last_24h: 0,
        revenue_last_30d: 0
      },
      merchants: {
        total_count: 0
      },
      agents: {
        active_last_24h: 0
      },
      top_endpoints: [],
      errors: []
    };
  }

  // Generic
  async get(url: string, params?: any) {
    const response = await this.client.get(url, { params });
    return response;
  }

  async post(url: string, data?: any) {
    const response = await this.client.post(url, data);
    return response;
  }

  async put(url: string, data?: any, config?: any) {
    const response = await this.client.put(url, data, config);
    return response;
  }

  async patch(url: string, data?: any, config?: any) {
    const response = await this.client.patch(url, data, config);
    return response;
  }
}

export const agentApi = new AgentApiClient();
