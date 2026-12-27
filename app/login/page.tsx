'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { ArrowRight, Command, KeyRound, Loader2, ScrollText, Webhook } from 'lucide-react';
import AgentGuideLink from '@/components/portal/AgentGuideLink';
import PasswordInput from '@/components/portal/PasswordInput';
import { agentApi } from '@/lib/api-client';
import { PORTAL_V2_ENABLED, SANDBOX_ENABLED } from '@/lib/features';
import { requestSandboxSetup, sandboxDestination } from '@/lib/sandbox-entry';

// v2 describes what the portal does today: no per-developer API log or latency view exists yet
// (Home and Logs say so), so the v2 copy doesn't promise one.
const v2Highlights = [
  {
    title: 'Connect your agent',
    description: SANDBOX_ENABLED
      ? 'Compare offers with MerchPaz and simulate an AgenPaz purchase with a test buyer.'
      : 'Create a production key, make your first call to the MCP door, and get live offers and checkout across merchants.',
    icon: Command,
  },
  {
    title: 'Keys and webhooks',
    description: 'Manage API keys and a signed webhook endpoint for order and refund updates.',
    icon: KeyRound,
  },
  {
    title: 'Earnings, early access',
    description: 'Bring your own product URL to AgenPaz or refer a shopper to a store. Eligible sales attributed to your app can earn commission under your agreement.',
    icon: ScrollText,
  },
];

const legacyHighlights = [
  {
    title: 'Production overview',
    description: 'Check API activity, recent events, latency, and attention items from one place.',
    icon: Command,
  },
  {
    title: 'Key and webhook access',
    description: 'Manage API keys, review webhook setup, and keep integration controls close to the surface.',
    icon: KeyRound,
  },
  {
    title: 'Operational entry points',
    description: 'Jump directly into docs, logs, endpoint usage, and order flow monitoring after sign-in.',
    icon: ScrollText,
  },
];

const consoleHighlights = PORTAL_V2_ENABLED ? v2Highlights : legacyHighlights;

export default function AgentLoginPage() {
  if (!SANDBOX_ENABLED) return <LoginForm setupSandbox={false} />;
  return (
    <Suspense fallback={<AgentGuideLink />}>
      <LoginWithDestination />
    </Suspense>
  );
}

function LoginWithDestination() {
  const params = useSearchParams();
  const next = sandboxDestination(params.toString());
  return <LoginForm setupSandbox={next === '/sandbox'} next={next} signup={next ? '/signup?' + params.toString() : '/signup'} />;
}

function LoginForm({ setupSandbox, next, signup = '/signup' }: { setupSandbox: boolean; next?: string | null; signup?: string }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    setExpired(new URLSearchParams(window.location.search).has('expired'));
  }, []);

  const handleLogin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setError('');

    try {
      const response = await agentApi.login(email, password);

      if (response.success && response.agent) {
        if (setupSandbox && response.token && response.agent.agent_id) {
          requestSandboxSetup(response.agent.agent_id);
          router.push('/sandbox');
        } else {
          router.push(next || '/dashboard');
        }
        return;
      }

      setError(response.detail || response.message || 'Invalid credentials.');
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Login failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--portal-canvas)] text-[var(--portal-fg)]">
      <div className="mx-auto flex min-h-screen max-w-7xl flex-col px-6 py-8 lg:grid lg:grid-cols-[1.08fr_0.92fr] lg:items-center lg:gap-10 lg:px-10">
        <section className="hidden lg:block">
          <div className="max-w-xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--portal-border-strong)] bg-white/72 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)] shadow-[var(--portal-shadow-card)]">
              <Webhook className="h-3.5 w-3.5 text-[var(--portal-accent)]" />
              Developer Console
            </div>

            <p className="mt-5 max-w-lg text-base leading-7 text-[var(--portal-fg-muted)]">
              {PORTAL_V2_ENABLED
                ? 'Connect your agent to Pivota: search products across merchants, get live offers, and check out.'
                : 'Production-ready access to API keys, usage, webhooks, orders, docs, and operational visibility for external integrations.'}
            </p>

            <div className="mt-10 grid gap-4">
              {consoleHighlights.map((item) => {
                const Icon = item.icon;

                return (
                  <div
                    key={item.title}
                    className="rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface)] px-5 py-4 shadow-[var(--portal-shadow-card)]"
                  >
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--portal-border-strong)] bg-[var(--portal-surface-muted)] text-[var(--portal-accent)]">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-[var(--portal-fg)]">{item.title}</p>
                        <p className="mt-1 text-sm leading-6 text-[var(--portal-fg-muted)]">{item.description}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section className="mx-auto flex w-full max-w-md flex-col justify-center lg:ml-0 lg:mr-auto">
          <div className="rounded-[28px] border border-[var(--portal-border-strong)] bg-[var(--portal-surface)] p-7 shadow-[var(--portal-shadow-overlay)] sm:p-8">
            <div className="flex items-center gap-3">
              <span className="pv-logo pv-logo--gradient pv-logo--lg" aria-hidden="true" />
              <div>
                <p className="pv-wordmark pv-wordmark--sm">Pivota</p>
                <p className="text-xs uppercase tracking-[0.16em] text-[var(--portal-fg-subtle)]">Developer Portal</p>
              </div>
            </div>

            <div className="mt-8">
              <h1 className="text-3xl font-semibold tracking-[-0.04em] text-[var(--portal-fg)]">Sign in</h1>
              <p className="mt-2 text-sm leading-6 text-[var(--portal-fg-muted)]">
                {setupSandbox
                  ? 'Open your sandbox. On first sign-in, we’ll create a separate test agent and show its key once.'
                  : next ? 'Sign in to continue to your sandbox resources.'
                  : PORTAL_V2_ENABLED
                    ? 'Use your developer account to manage keys, webhooks and earnings.'
                    : 'Use your developer account to manage keys, review usage, and monitor production integrations.'}
              </p>
            </div>

            <AgentGuideLink />

            {expired && !error ? (
              <div role="status" className="mt-6 rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-3 text-sm text-[var(--portal-fg)]">
                Your session has expired. Sign in again to continue.
              </div>
            ) : null}

            {error ? (
              <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {error}
              </div>
            ) : null}

            <form onSubmit={handleLogin} className="mt-6 space-y-5">
              <label className="block">
                <span className="mb-2 block text-sm font-medium text-[var(--portal-fg)]">Email</span>
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                  autoComplete="email"
                  className="w-full rounded-2xl border border-[var(--portal-border-strong)] bg-[var(--portal-surface)] px-4 py-3 text-sm text-[var(--portal-fg)] outline-none focus:border-[var(--portal-accent)]"
                  placeholder="developer@company.com"
                />
              </label>

              <label className="block">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <span className="text-sm font-medium text-[var(--portal-fg)]">Password</span>
                  <Link
                    href="/forgot-password"
                    className="text-xs font-medium text-[var(--portal-accent)] hover:text-[var(--portal-accent-strong)]"
                  >
                    Forgot password?
                  </Link>
                </div>
                <PasswordInput
                  id="password"
                  label="Password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  autoComplete="current-password"
                  className="w-full rounded-2xl border border-[var(--portal-border-strong)] bg-[var(--portal-surface)] px-4 py-3 text-sm text-[var(--portal-fg)] outline-none focus:border-[var(--portal-accent)]"
                  placeholder="Enter your password"
                />
              </label>

              <button
                type="submit"
                disabled={loading}
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--portal-accent)] px-4 py-3 text-sm font-medium text-white hover:bg-[var(--portal-accent-strong)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Signing in…</span>
                  </>
                ) : (
                  <>
                    <span>{setupSandbox ? 'Sign in and set up sandbox' : 'Sign in'}</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>
            {setupSandbox && (
              <Link href="/login" className="mt-4 block text-center text-sm font-medium text-[var(--portal-accent)]">
                Sign in without sandbox setup
              </Link>
            )}

            <div className="mt-6 rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface-muted)] px-4 py-4">
              <p className="text-sm font-medium text-[var(--portal-fg)]">Need access?</p>
              <p className="mt-1 text-sm leading-6 text-[var(--portal-fg-muted)]">
                Create a developer account to register your agent and get your API key.
              </p>
              <Link
                href={signup}
                className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-[var(--portal-accent)] hover:text-[var(--portal-accent-strong)]"
              >
                <span>Create developer account</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
