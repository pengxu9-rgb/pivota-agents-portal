'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, CheckCircle2, Circle, KeyRound, Webhook } from 'lucide-react';
import StatusBadge from '@/components/portal/StatusBadge';
import SurfaceCard from '@/components/portal/SurfaceCard';
import { agentApi } from '@/lib/api-client';
import { SANDBOX_ENABLED } from '@/lib/features';

export default function OnboardingPage() {
  const router = useRouter();
  const [authenticated, setAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [steps, setSteps] = useState<
    Array<{ id: string; title: string; description: string; href: string; done: boolean }>
  >([]);

  useEffect(() => {
    const token = localStorage.getItem('agent_token');
    if (!token) {
      router.replace('/signup');
      return;
    }

    if (SANDBOX_ENABLED) {
      router.replace('/sandbox');
      return;
    }

    setAuthenticated(true);
    void loadSignals();
  }, [router]);

  const loadSignals = async () => {
    try {
      setLoading(true);
      const [keysResult, metricsResult, issuersResult, webhookResult, orderEventsResult] = await Promise.allSettled([
        agentApi.getApiKeys(),
        agentApi.getMetricsSummary(),
        agentApi.getIdentityIssuers(),
        agentApi.getWebhookConfig(),
        agentApi.getOrderEvents(10),
      ]);

      const keys = keysResult.status === 'fulfilled' ? keysResult.value?.keys || [] : [];
      const metrics = metricsResult.status === 'fulfilled' ? metricsResult.value : null;
      const issuers = issuersResult.status === 'fulfilled' && Array.isArray(issuersResult.value?.issuers) ? issuersResult.value.issuers : [];
      const webhook = webhookResult.status === 'fulfilled' ? webhookResult.value?.config : null;
      const orderEvents = orderEventsResult.status === 'fulfilled' ? orderEventsResult.value?.events || [] : [];

      setSteps([
        {
          id: 'key',
          title: 'Create your first API key',
          description: 'Provision a dedicated production or test key for authenticated requests.',
          href: '/api-keys',
          done: keys.some((key: any) => key?.status === 'active'),
        },
        {
          id: 'request',
          title: 'Make your first MCP call',
          description: 'Call search_catalog on the MCP door with your key to confirm it works from your environment.',
          href: '/docs?tab=mcp',
          done: (metrics?.overview?.total_requests ?? 0) > 0,
        },
        {
          id: 'issuer',
          title: 'Register your buyer-token issuer',
          description: 'start_purchase needs a signed token for the buyer from an issuer you register in Settings. Without one, a purchase answers USER_AUTH_REQUIRED.',
          href: '/settings',
          done: issuers.some((issuer: any) => issuer?.status === 'active'),
        },
        {
          id: 'webhook',
          title: 'Configure webhook delivery',
          description: 'Set a destination URL and subscribe to the events your integration needs.',
          href: '/webhooks',
          done: Boolean(webhook?.enabled && webhook?.destination_url),
        },
        {
          id: 'test',
          title: 'Send a webhook test event',
          description: 'Verify your destination and signing-secret validation before live traffic.',
          href: '/webhooks',
          done: Boolean(webhook?.last_test_status === 'delivered'),
        },
        {
          id: 'orders',
          title: 'Test a purchase in the sandbox',
          description: 'In the sandbox, call start_purchase on the MCP door, then follow it with get_order. Purchases go through MCP only; production purchasing is enabled per partner.',
          href: '/docs?tab=sandbox',
          done: orderEvents.length > 0,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  // The checklist reads the signed-in account's keys, requests, webhooks and orders.
  // A visitor without a session has none of those yet: send them to the sign-up form.
  if (!authenticated) {
    return null;
  }

  return (
    <main className="min-h-screen bg-[var(--portal-canvas)] px-6 py-10 text-[var(--portal-fg)]">
      <div className="mx-auto max-w-5xl space-y-8">
        <div className="space-y-4">
          <StatusBadge tone="production">Production onboarding</StatusBadge>
          <h1 className="text-4xl font-semibold tracking-[-0.04em] text-[var(--portal-fg)]">Complete the developer setup checklist</h1>
          <p className="max-w-3xl text-base leading-7 text-[var(--portal-fg-muted)]">
            This checklist is derived from real portal signals. It updates as you create keys, call the MCP door, register a buyer-token issuer, configure webhooks, and test purchases.
          </p>
        </div>

        {loading ? (
          <div className="grid gap-4">
            {[0, 1, 2].map((item) => <div key={item} className="h-20 animate-pulse rounded-2xl bg-slate-100" />)}
          </div>
        ) : (
          <div className="space-y-4">
            {steps.map((step) => (
              <SurfaceCard key={step.id} className="p-5">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    {step.done ? (
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                    ) : step.id === 'webhook' || step.id === 'test' ? (
                      <Webhook className="mt-0.5 h-5 w-5 shrink-0 text-[var(--portal-accent)]" />
                    ) : step.id === 'key' ? (
                      <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-[var(--portal-accent)]" />
                    ) : (
                      <Circle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--portal-fg-subtle)]" />
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-semibold text-[var(--portal-fg)]">{step.title}</h2>
                        <StatusBadge tone={step.done ? 'success' : 'neutral'}>{step.done ? 'Done' : 'Pending'}</StatusBadge>
                      </div>
                      <p className="mt-2 text-sm text-[var(--portal-fg-muted)]">{step.description}</p>
                    </div>
                  </div>
                  <Link
                    href={step.href}
                    className="inline-flex items-center gap-2 rounded-xl border border-[var(--portal-border-strong)] bg-white px-3 py-2 text-sm font-medium text-[var(--portal-fg-muted)] hover:bg-[var(--portal-surface-muted)]"
                  >
                    <span>Open</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              </SurfaceCard>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
