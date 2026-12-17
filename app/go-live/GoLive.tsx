'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check, RefreshCw, Rocket } from 'lucide-react';
import {
  acceptPartnerTerms, fetchGoLive, fetchPartnerTerms, GoLiveError, type GoLive as GoLiveState, type GoLiveCheck,
  type GoLiveFix, type PartnerTerms, type StarterLimits,
} from '@/lib/go-live-api';
import { acceptReady, noticeOf, parseTerms } from '@/lib/partner-terms-markdown';
import { AcceptForm, TermsText } from '@/lib/partner-terms-view';
import s from '../sandbox/sandbox.module.css';

const STATUS: Record<GoLiveState['status'], { label: string; text: string }> = {
  not_ready: {
    label: 'Not ready',
    text: 'Finish the checks below. Each one updates on its own after you fix it.',
  },
  live: {
    label: 'Live',
    text: 'Your agent can place live purchases at any store with its ak_live_ key and production buyer issuer.',
  },
  paused: {
    label: 'Paused',
    text: 'Live purchases are paused for this agent. Purchases already under way finish as usual. Contact Pivota to resume.',
  },
};

const TITLE: Record<GoLiveCheck['name'], string> = {
  agent_active_key: 'An active live API key',
  issuer_registered: 'Production buyer issuer registered',
  sandbox_issuer: 'Sandbox buyer issuer registered',
  sandbox_purchase_completed: 'A sandbox purchase completed',
  owner_terms_accepted: 'Partner terms accepted by the account owner',
};

const REASON: Record<string, string> = {
  not_checked_yet: 'Not checked yet.',
  agent_missing: 'This agent was not found.',
  agent_inactive: 'This agent is deactivated.',
  no_live_key: 'Create an ak_live_ key.',
  no_issuer: 'Register the issuer that signs your buyer tokens.',
  jwks_unreachable: 'We could not read signing keys from your JWKS URL. Check it serves valid keys over HTTPS.',
  sandbox_not_set_up: 'Set up your sandbox.',
  no_sandbox_issuer: 'Register a buyer issuer in your sandbox.',
  no_completed_purchase: 'Complete one simulated purchase in your sandbox.',
  sandbox_unavailable: 'The sandbox did not answer during the last check. It is checked again automatically.',
  check_failed: 'This check could not run. It is retried automatically.',
  terms_placeholder: 'Pivota’s partner terms are not published yet. Live purchases open after the account owner accepts the published terms below.',
  terms_not_accepted: 'The account owner needs to accept the current partner terms below.',
  no_owner: 'This agent has no account owner. An owner of your account needs to accept the partner terms below.',
};

// partner_terms is fixed on this page (the section below), never on another site.
const FIX: Record<GoLiveFix, { href: string; label: string }> = {
  api_keys: { href: '/api-keys', label: 'API keys' },
  buyer_identity: { href: '/settings#buyer-identity', label: 'Buyer identity' },
  sandbox: { href: '/sandbox', label: 'Sandbox' },
  partner_terms: { href: '#partner-terms', label: 'Partner terms' },
};

function Terms({ reload }: { reload: () => void }) {
  const [terms, setTerms] = useState<PartnerTerms | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [checked, setChecked] = useState(false);
  const notice = useMemo(() => (terms ? noticeOf(parseTerms(terms.text)) : null), [terms]);

  const load = useCallback(async () => {
    const id = localStorage.getItem('agent_id');
    const token = localStorage.getItem('agent_token');
    if (!id || !token) return;
    try {
      setTerms(await fetchPartnerTerms(id, token));
      setChecked(false);
    } catch {
      setMessage('Could not load the partner terms. Refresh to try again.');
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function accept() {
    const id = localStorage.getItem('agent_id');
    const token = localStorage.getItem('agent_token');
    if (!terms || !id || !token || busy || !acceptReady(checked, name)) return;
    setBusy(true);
    setMessage('');
    try {
      setTerms(await acceptPartnerTerms(id, token, terms, name));
      setMessage('Accepted. The next check picks it up.');
      reload();
    } catch (e) {
      if (e instanceof GoLiveError && e.code === 'terms_changed') {
        setMessage('The terms changed while you were reading. Read the new version below.');
        await load();
      } else if (e instanceof GoLiveError && e.code === 'not_owner') {
        setMessage('Only the account owner can accept the partner terms.');
      } else if (e instanceof GoLiveError && e.code === 'invalid_acceptance') {
        setMessage('Enter the business legal name and tick the statement to accept.');
      } else {
        setMessage('Could not record your acceptance. Try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  return <section className={s.panel} id="partner-terms" aria-labelledby="partner-terms-title">
    <h2 id="partner-terms-title">Partner terms</h2>
    {message && <p role="status">{message}</p>}
    {!terms ? (!message && <p role="status">Loading the partner terms…</p>) : <>
      <p>Version <code>{terms.terms_version}</code>{terms.accepted_at
        ? ` · accepted ${when(terms.accepted_at)} for ${terms.business_legal_name}` : ''}
        {!terms.placeholder && <> · <Link href={`/partner-terms/${encodeURIComponent(terms.terms_version)}`}>
          Public copy of these terms</Link></>}</p>
      {terms.placeholder && <p className={s.info}>These are placeholder terms. Accepting them is recorded, but live
        purchases open only after Pivota publishes its partner terms and the account owner accepts them.</p>}
      <div tabIndex={0} aria-label="Partner terms text" style={{ maxHeight: '28rem', overflowY: 'auto' }}>
        <TermsText text={terms.text} />
      </div>
      {terms.accepted_at ? <p><Check aria-label="Accepted" /> Accepted.</p>
        : terms.can_accept ? <AcceptForm version={terms.terms_version} notice={notice} name={name} checked={checked}
            busy={busy} onAccept={() => void accept()} onChecked={setChecked}
            onName={value => { setName(value); setChecked(false); }} />
          : <p>Only the account owner can accept the partner terms.</p>}
    </>}
  </section>;
}

function money(minor: number, currency: string) {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(minor / 100);
}

function Limits({ limits }: { limits: StarterLimits }) {
  const spend = Object.entries(limits.spend_per_day_minor).map(([code, minor]) => money(minor, code)).join(', ');
  return <section className={s.panel} aria-labelledby="starter-limits">
    <h2 id="starter-limits">Starter limits</h2>
    <p>Up to {limits.orders_per_day} orders a day, and up to {spend} a day in each currency (UTC days). A purchase
      past them is refused with <code>agent_daily_limit_reached</code>. They lift after {limits.lift_after_clean_orders} completed
      purchases.</p>
  </section>;
}

function when(iso: string | null) {
  if (!iso) return 'not yet';
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  return new Date(iso).toLocaleString();
}

export default function GoLive() {
  const router = useRouter();
  const [state, setState] = useState<GoLiveState | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);

  const load = useCallback(async () => {
    if (locked.current) return;
    const id = localStorage.getItem('agent_id');
    const token = localStorage.getItem('agent_token');
    if (!id || !token) {
      router.replace('/login');
      return;
    }
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      setState(await fetchGoLive(id, token));
    } catch (e) {
      if (e instanceof GoLiveError && e.status === 401) router.replace('/login');
      else if (e instanceof GoLiveError && e.code === 'disabled') setError('Go-live status isn’t available yet.');
      else if (e instanceof GoLiveError && e.code === 'not_owner') setError('Sign in as the owner of this agent.');
      else setError('Could not load your go-live status. Refresh to try again.');
    } finally {
      setBusy(false);
      locked.current = false;
    }
  }, [router]);

  useEffect(() => { void load(); }, [load]);

  const status = state ? STATUS[state.status] : null;
  return <div className={s.page}>
    <header className={s.header}>
      <div>
        <div className={s.row}>
          <h1>Go live</h1>
          {status && <span className={s.badge}><Rocket /> {status.label}</span>}
        </div>
        <p>Live purchases open on their own once every check passes, at any store. You never need to send store
          domains, product links or a consent version: your agent sends what each purchase needs.</p>
      </div>
      <button className={s.link} aria-label="Refresh go-live status" disabled={busy} onClick={() => void load()}>
        <RefreshCw /> Refresh
      </button>
    </header>
    {error && <div role="alert" className={s.warning}><span>{error}</span></div>}
    {!state ? (!error && <p role="status">Checking your status…</p>) : <>
      <p role="status" className={s.info}>{status?.text}</p>
      <section className={s.panel}>
        {state.checks.map((c, i) => <div key={c.name} className={s.step}>
          <span className={c.passed ? s.complete : s.number}>{c.passed ? <Check aria-label="Done" /> : i + 1}</span>
          <div className={s.stack}>
            <h2>{TITLE[c.name]}</h2>
            {c.passed ? <p>Done.</p> : <>
              <p>{REASON[c.reason] ?? REASON.check_failed}</p>
              {c.fix === 'partner_terms'
                ? <a className={s.button} href={FIX[c.fix].href}>Read the partner terms <ArrowRight /></a>
                : <Link className={s.button} href={FIX[c.fix].href}>Fix in {FIX[c.fix].label} <ArrowRight /></Link>}
            </>}
          </div>
        </div>)}
      </section>
      {state.starter_limits && <Limits limits={state.starter_limits} />}
      <Terms reload={() => void load()} />
      <p>Last checked {when(state.checked_at)}. Checks run again within {state.next_check_within_minutes} minutes.</p>
    </>}
  </div>;
}
