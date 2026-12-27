'use client';

import Link from 'next/link';
import { commissionCoverage, commissionGuide, partnerContact, referralDemo } from '@/lib/developer-journey';
import { Badge, PageHeader } from '../ui';
import { useSignedIn } from '../useSignedIn';

// Early access only. Network terms are illustrative, never a balance, rate or
// settlement schedule for a partner's direct-URL purchases.
const NETWORK_TERMS = [
  { head: 'Share of net commission', body: 'Your written agreement sets your share of the net commission Pivota receives.' },
  { head: 'Quarterly', body: 'After each quarter closes, we pay out the commission that settled during it.' },
  { head: '$50 minimum', body: 'A smaller balance rolls over to the next quarter.' },
  { head: 'Settled only', body: 'Only commission the network has paid to Pivota counts toward a payout.' },
];

const STAGES: { label: string; tone: 'neu' | 'ok' | 'err'; body: string }[] = [
  { label: 'Pending', tone: 'neu', body: 'The network reported the commission.' },
  { label: 'Confirmed', tone: 'neu', body: 'The network locked it.' },
  { label: 'Settled', tone: 'ok', body: 'The network paid Pivota.' },
  { label: 'Paid out', tone: 'ok', body: 'We paid it to you.' },
];

export default function EarningsPage() {
  const ready = useSignedIn();
  if (!ready) return <main className="pv2-main" aria-busy="true" />;

  return (
    <main className="pv2-main">
      <PageHeader
        title="Pivota partner commissions"
        badge={<Badge tone="neu">Early access</Badge>}
        description={commissionCoverage}
      />

      <div className="pv2-earn-routes">
        <section className="pv2-card pv2-card-pad">
          <h2 className="pv2-h2">Your own product URL</h2>
          <p className="pv2-muted">
            Bring the merchant’s direct product page to AgenPaz. You can qualify for commission without a MerchPaz search.
            Give only the buyer the private approval link unchanged.
          </p>
          <p className="pv2-muted">
            Standard AgenPaz checkout removes third-party affiliate tracking. Pivota assesses your commission separately.
          </p>
          <div><Link className="pv2-btn" href="/agents#product-link">See a product URL example</Link></div>
        </section>
        <section className="pv2-card pv2-card-pad">
          <h2 className="pv2-h2">Pivota referral to a store</h2>
          <p className="pv2-muted">
            Pass the returned <code>affiliate_url</code> unchanged, including its tracking parameters. A qualifying sale can earn
            commission when the buyer checks out at the store. No AgenPaz call is required for this referral.
          </p>
          <p className="pv2-muted">The referral simulator creates no order or earnings.</p>
          <div><a className="pv2-btn" href={referralDemo} target="_blank" rel="noopener noreferrer">Try a sample referral</a></div>
        </section>
      </div>

      <section className="pv2-card pv2-card-clip">
        <div className="pv2-card-head"><h2 className="pv2-h2">How you earn</h2></div>
        <div className="pv2-steps">
          <div className="pv2-step">
            <span className="pv2-step-mark">1</span>
            <div className="pv2-step-body">
              <div className="pv2-step-title">Check program coverage</div>
              <div className="pv2-muted">
                Your agreement sets your share. Confirm coverage with a public example URL, seller and market.
                Keep keys, private links and buyer details out of your request.
              </div>
            </div>
            <a href={partnerContact} className="pv2-step-aside">Ask about a route</a>
          </div>
          <div className="pv2-step">
            <span className="pv2-step-mark">2</span>
            <div className="pv2-step-body">
              <div className="pv2-step-title">Use your own production key for real shoppers</div>
              <div className="pv2-muted">Your key identifies your integration. Rank offers by buyer needs and disclose any commission alongside the recommendation.</div>
            </div>
            <Link href="/api-keys" className="pv2-step-aside">API keys</Link>
          </div>
          <div className="pv2-step">
            <span className="pv2-step-mark">3</span>
            <div className="pv2-step-body">
              <div className="pv2-step-title">Check credit separately from order status</div>
              <div className="pv2-muted">
                MerchPaz attributes qualifying sales under active programs. A click, key or completed order alone cannot establish credit.
                Resolve overlapping claims with Pivota and count each qualifying sale once.
                Returns and cancellations can reverse credit. Sandbox orders earn nothing.
              </div>
            </div>
            <a href={commissionGuide} className="pv2-step-aside">Review requirements</a>
          </div>
        </div>
      </section>

      <section className="pv2-card pv2-card-clip">
        <div className="pv2-card-head">
          <h2 className="pv2-h2">Network referral settlement</h2>
          <p className="pv2-muted">
            These terms and stages apply only if your network referral agreement includes them.
            Confirm settlement terms for direct AgenPaz purchases separately.
          </p>
        </div>
        <div className="pv2-earn-terms">
          {NETWORK_TERMS.map((term) => (
            <div key={term.head} className="pv2-earn-term">
              <div className="pv2-strong">{term.head}</div>
              <div className="pv2-muted">{term.body}</div>
            </div>
          ))}
        </div>
        <ol className="pv2-earn-stages" aria-label="Network commission stages">
          {STAGES.map((stage, index) => (
            <li key={stage.label} className="pv2-earn-stage">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <span className="pv2-muted pv2-small" aria-hidden="true">{index + 1}</span>
                <Badge tone={stage.tone}>{stage.label}</Badge>
              </span>
              <span className="pv2-muted">{stage.body}</span>
            </li>
          ))}
        </ol>
        <div className="pv2-earn-reversed">
          <Badge tone="err">Reversed</Badge>
          <span className="pv2-muted">A return or cancellation can reverse the commission at any stage before payout.</span>
        </div>
      </section>
    </main>
  );
}
