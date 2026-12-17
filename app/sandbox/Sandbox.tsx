'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, ArrowUpRight, Check, FlaskConical, KeyRound, Plus, RefreshCw } from 'lucide-react';
import {
  createSandboxApi, SandboxError, type SandboxApi, type SandboxCreated,
  type SandboxKeyList, type SandboxReadiness,
} from '@/lib/sandbox-api';
import { activationGuide, activationRequest, referralDemo } from '@/lib/developer-journey';
import { consumeSandboxSetup, sandboxSignIn } from '@/lib/sandbox-entry';
import { GO_LIVE_ENABLED } from '@/lib/features';
import { CatalogTest, CopyButton, Secret } from './Controls';
import Checkout from './Checkout';
import s from './sandbox.module.css';

function message(error: unknown) {
  if (error instanceof SandboxError) {
    const messages: Record<string, string> = {
      disabled: 'Self-service setup isn’t available yet. See the sandbox guide for partner access.',
      too_many_agents: 'You’ve reached the sandbox agent limit. Use an existing app or contact Pivota.',
      too_many_keys: 'Revoke an unused key before creating another one.',
      slow_down: 'Too many requests. Wait a minute before trying again.',
      issuer_taken: 'This issuer already belongs to another agent.',
      issuer_not_found: 'Check the issuer ID from your registration.',
      invalid_algs: 'Select at least one supported signing algorithm.',
      invalid_required_scopes: 'Check the scopes. Use up to 20 space-separated values.',
      jwks_unreachable: 'Check that your public JWKS URL serves valid signing keys over HTTPS.',
      key_not_found: 'This key is no longer available. Refresh the list.',
      sandbox_unavailable: 'The sandbox isn’t responding. Refresh to check the latest status.',
      bad_response: 'The response could not be verified. Refresh before trying again.',
    };
    if (messages[error.code]) return messages[error.code];
    if (error.status === 403) return 'Sign in as the owner of this app to manage its sandbox.';
    if (error.status === 422) return 'Check the issuer, audience and public JWKS URL.';
  }
  return 'Could not complete this request. Refresh to check the latest status.';
}

function Step({ index, title, done, children }: { index: number; title: string; done?: boolean; children: ReactNode }) {
  return <section className={s.step}>
    <span className={done ? s.complete : s.number}>{done ? <Check aria-label="Complete" /> : index}</span>
    <div className={s.stack}><h2>{title}</h2>{children}</div>
  </section>;
}

export default function Sandbox() {
  const router = useRouter();
  const [session, setSession] = useState<{ id: string; api: SandboxApi }>();
  useEffect(() => {
    const id = localStorage.getItem('agent_id');
    const token = localStorage.getItem('agent_token');
    if (!id || !token) {
      router.replace(sandboxSignIn(window.location.hash));
      return;
    }
    setSession({ id, api: createSandboxApi(id, token) });
    function invalidate() {
      setSession(undefined);
      router.replace('/login');
    }
    function sync() {
      if (localStorage.getItem('agent_id') !== id || localStorage.getItem('agent_token') !== token) invalidate();
    }
    window.addEventListener('storage', sync);
    window.addEventListener('pageshow', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('pageshow', sync);
    };
  }, [router]);

  return session ? <Workspace {...session} /> : null;
}

function Workspace({ id, api }: { id: string; api: SandboxApi }) {
  const router = useRouter();
  const [agent, setAgent] = useState<string | null>();
  const [keys, setKeys] = useState<SandboxKeyList | null>(null);
  const [ready, setReady] = useState<SandboxReadiness | null>(null);
  const [issued, setIssued] = useState<Extract<SandboxCreated, { result: 'created' }> | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const [searched, setSearched] = useState(false);

  const mounted = agent === null || !!ready;
  // The authenticated controls mount after the browser's initial fragment scroll.
  useEffect(() => {
    if (!mounted) return;
    const hash = window.location.hash;
    if (hash === '#test-card' || hash === '#go-live') {
      document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'center' });
    }
  }, [mounted]);

  async function run(operation: () => Promise<void>) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await operation();
    } catch (e) {
      if (e instanceof SandboxError && e.status === 401) {
        setIssued(null);
        router.replace(sandboxSignIn(window.location.hash));
      } else {
        setError(message(e));
      }
    } finally {
      setBusy(false);
      locked.current = false;
    }
  }

  async function refresh() {
    const [list, status] = await Promise.allSettled([api.listKeys(), api.readiness()]);
    setKeys(list.status === 'fulfilled' ? list.value : null);
    setReady(status.status === 'fulfilled' ? status.value : null);
    if (list.status === 'rejected') throw list.reason;
    setIssued(old => old && list.value.keys.some(key => key.key_id === old.key_id && key.status === 'revoked') ? null : old);
    if (status.status === 'rejected') throw status.reason;
  }

  async function issue(first: boolean) {
    const created = await (first ? api.setup() : api.createKey());
    setAgent(created.sandbox_agent_id);
    if (created.result === 'created') {
      setIssued(created);
    } else {
      setNotice('This sandbox already exists. If you missed the key, create a new one and revoke the unused key.');
    }
    await refresh();
  }

  async function load() {
    const firstVisit = consumeSandboxSetup(id);
    const setup = await api.getSetup();
    setAgent(setup.sandbox_agent_id);
    if (setup.set_up) await refresh();
    else if (firstVisit) await issue(true);
  }

  useEffect(() => {
    // A prefetch or a Strict Mode remount must never mint another credential.
    let active = true;
    void Promise.resolve().then(() => { if (active) void run(load); });
    function clearSecret() { setIssued(null); }
    window.addEventListener('pagehide', clearSecret);
    return () => {
      active = false;
      window.removeEventListener('pagehide', clearSecret);
    };
  }, []);

  const activeKeys = keys?.keys.filter(key => key.status === 'active') ?? [];
  const atLimit = keys && activeKeys.length >= keys.max_active_keys;
  const hasKey = !!issued || activeKeys.length > 0;
  const createButton = <button className={s.button} disabled={busy || !keys || !!issued || !!atLimit}
    onClick={() => void run(() => issue(false))}><Plus /> New test key</button>;

  return <div className={s.page}>
    <header className={s.header}>
      <div>
        <div className={s.row}><h1>Sandbox</h1><span className={s.badge}><FlaskConical /> Test mode</span></div>
        <p>Compare offers with MerchPaz and test buyer approval with AgenPaz. No charges or live orders.</p>
      </div>
      <Link className={s.link} href="/docs?tab=sandbox" target="_blank" rel="noopener">Sandbox guide <ArrowUpRight /></Link>
    </header>
    {error && <div role="alert" className={s.warning}>
      <span>{error}</span>
      <button disabled={busy} className={s.link} onClick={() => void run(agent ? refresh : load)}>Refresh</button>
    </div>}
    {notice && <p role="status" className={s.info}>{notice}</p>}

    {agent === undefined ? (!error && <p role="status">Checking your sandbox…</p>) :
      <div className={s.layout}>
        <div className={s.panel}>
          <Step index={1} title={agent ? 'Your test key' : 'Set up your sandbox'} done={hasKey}>
            {!agent ? <>
              <p>Create a test agent and its first API key in one step. Your production credentials stay separate.</p>
              <button className={s.primary} disabled={busy} onClick={() => void run(() => issue(true))}>
                {busy ? 'Setting up…' : 'Set up sandbox'} <ArrowRight />
              </button>
            </> : issued ? <Secret value={issued.key} dismiss={() => setIssued(null)} /> :
              hasKey ? <p>Use a saved <code>ak_test_</code> key. If you lost it, create a replacement and revoke the old key.</p> :
              keys ? <><p>You have no active test keys.</p>{createButton}</> : <p>Refresh to check your keys.</p>}
          </Step>
          <Step index={2} title="Search with MerchPaz" done={searched}>
            {hasKey ? <CatalogTest key={activeKeys.map(key => key.key_id).join(',')} secret={issued?.key} onSearch={() => setSearched(true)} /> :
              <p>Use a test key to run your first <code>search_catalog</code> call.</p>}
          </Step>
          <Step index={3} title="Simulate checkout with AgenPaz" done={ready?.test_purchase_completed}>
            {agent ? <Checkout api={api} ready={ready} busy={busy} run={op => void run(op)} refresh={refresh} /> :
              <p id="test-card">Set up your sandbox to access the test card guide, register a buyer issuer and approve a test order.</p>}
          </Step>
        </div>

        <aside className={s.sidebar}>
          <section className={s.panel}>
            <div className={s.asideBlock}>
              <h2>Connection</h2>
              <div className={s.field}><span>MCP endpoint</span><code>https://sandbox.mcp.pivota.cc/mcp</code></div>
              {agent && <div className={s.field}><span>Sandbox agent ID</span><code>{agent}</code></div>}
            </div>
            {agent && <div className={s.asideBlock}>
              <div className={s.between}><h2>Test keys</h2>
                <button className={s.link} aria-label="Refresh sandbox" disabled={busy} onClick={() => void run(refresh)}><RefreshCw /></button>
              </div>
              {keys && <p>{activeKeys.length} of {keys.max_active_keys} active keys</p>}
              {keys?.keys.map(key => <div key={key.key_id} className={s.keyRow}>
                <div>
                  <code>{key.prefix}…</code>
                  <p>#{key.key_id} · {key.status === 'revoked' ? 'Revoked' : key.last_used ? 'Last used ' + key.last_used.slice(0, 10) : 'No usage recorded'}</p>
                </div>
                {key.status === 'active' && <button disabled={busy} className={s.danger} onClick={() => {
                  if (!window.confirm('Revoke test key #' + key.key_id + ' (' + key.prefix + '…)? Any integration using it will stop working.')) return;
                  void run(async () => {
                    await api.revokeKey(key.key_id);
                    if (issued?.key_id === key.key_id) setIssued(null);
                    setNotice('Test key #' + key.key_id + ' revoked.');
                    await refresh();
                  });
                }}>Revoke</button>}
              </div>)}
              {hasKey && createButton}
              {issued ? <p>Save and clear your new key before creating another.</p> : atLimit && <p>Revoke an unused key to free a slot.</p>}
            </div>}
          </section>
          <section className={s.panel}>
            <div className={s.asideBlock}>
              <h2>Test a referral</h2>
              <p>See how MerchPaz credits a qualifying sale. This practice example creates no earnings.</p>
              <a href={referralDemo} className={s.link} target="_blank" rel="noopener noreferrer">Try the CPS demo <ArrowUpRight /></a>
            </div>
            <div className={s.asideBlock} id="go-live">
              <h2><KeyRound /> Live checkout</h2>
              <p>{GO_LIVE_ENABLED ? 'Live purchases open on their own once your checks pass.' : 'Invitation only for approved agents and stores.'} The pilot supports US shipping and USD payments.</p>
              <ul className={s.checklist}>
                <li>{ready?.issuer_registered ? <Check aria-label="Complete" /> : <span />} Test issuer registered</li>
                <li>{ready?.test_purchase_completed ? <Check aria-label="Complete" /> : <span />} Simulated purchase complete</li>
              </ul>
              {GO_LIVE_ENABLED ? <>
                <p>Live access opens automatically once every check passes, with starter daily limits at first. You’ll need a separate production key and issuer.</p>
                <Link className={s.button} href="/go-live">See your go-live status <ArrowRight /></Link>
              </> : <>
                <p>Request a partner review by email. You’ll need a separate production key and issuer for live purchases.</p>
                <a className={s.button} href={activationRequest}>Request live access <ArrowRight /></a>
              </>}
              <a className={s.link} href={activationGuide} target="_blank" rel="noopener noreferrer">Review activation steps <ArrowUpRight /></a>
            </div>
          </section>
        </aside>
      </div>}
  </div>;
}
