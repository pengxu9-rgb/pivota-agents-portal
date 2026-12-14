import Link from 'next/link';
import { useState } from 'react';
import { ArrowUpRight, RefreshCw } from 'lucide-react';
import { SandboxError, type SandboxApi, type SandboxReadiness } from '@/lib/sandbox-api';
import { offlinePreview, previewDescription, purchaseGuide, starter } from '@/lib/developer-journey';
import s from './sandbox.module.css';

type Props = {
  api: SandboxApi;
  ready: SandboxReadiness | null;
  busy: boolean;
  run: (operation: () => Promise<void>) => void;
  refresh: () => Promise<void>;
};

export default function Checkout({ api, ready, busy, run, refresh }: Props) {
  const [issuerId, setIssuerId] = useState<number>();
  const [checked, setChecked] = useState(false);
  const [editing, setEditing] = useState(false);
  if (!ready) return <p>Refresh to check buyer identity and purchase status.</p>;
  return (
    <>
      <p>{ready.issuer_registered
        ? 'Your test issuer is registered. Sign a buyer token and use the same buyer throughout checkout.'
        : 'Register the service that signs your test buyer tokens. Use separate signing keys for the sandbox.'}
      </p>
      <details className={s.details}>
        <summary>Start with a sample buyer</summary>
        <p>Download the <a className={s.link} href={starter} target="_blank" rel="noopener noreferrer">Node.js starter <ArrowUpRight /></a> and review it before running. Use Node.js 20 or newer in a private folder.</p>
        <p>{previewDescription}</p>
        <pre>{offlinePreview}</pre>
        <p>To run a sandbox purchase, create a separate signing key for your test buyer.</p>
        <pre>node pivota-sandbox.mjs init</pre>
        <p>Host only <code>pivota-sandbox.jwks.json</code> at a public HTTPS URL. Keep the signing key private. Enter the printed issuer, the public key URL and the audience below.</p>
        <p>Follow the <a className={s.link} href={purchaseGuide} target="_blank" rel="noopener noreferrer">checkout tutorial <ArrowUpRight /></a> to configure your key, review buyer consent and run the simulation.</p>
      </details>
      {issuerId && <p role="status" className={s.success}>Issuer registered. Save issuer ID <code>{issuerId}</code> for removal.</p>}
      <button type="button" className={s.button} aria-expanded={editing} disabled={busy} onClick={() => setEditing(!editing)}>
        {editing ? 'Cancel' : ready.issuer_registered ? 'Manage buyer issuer' : 'Register buyer issuer'}
      </button>
      {editing && <>
        <form className={s.form} onSubmit={e => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const field = (key: string) => String(form.get(key)).trim();
          if (ready.issuer_registered && !window.confirm('Saving the same issuer replaces its signing settings, including any authorized party and required scopes. Continue?')) return;
          const algorithms = form.getAll('alg').map(String);
          const scopes = field('scopes').split(/[\s,]+/).filter(Boolean);
          run(async () => {
            if (!algorithms.length) throw new SandboxError(422, 'invalid_algs');
            const result = await api.putIssuer({
              issuer: field('issuer'), jwks_uri: field('jwks_uri'), audience: field('audience'),
              algs: algorithms, authorized_party: field('party') || undefined,
              required_scopes: scopes.length ? scopes : undefined,
            });
            setIssuerId(result.issuer_id);
            setEditing(false);
            await refresh();
          });
        }}>
          <label className={s.label}>Issuer (iss)
            <input name="issuer" maxLength={512} required placeholder="https://auth.example.com" />
          </label>
          <label className={s.label}>Public JWKS URL
            <input name="jwks_uri" maxLength={512} required type="url" pattern="https://.+" placeholder="https://auth.example.com/.well-known/jwks.json" />
          </label>
          <label className={s.label}>Audience (aud)
            <input name="audience" maxLength={512} required placeholder="Your sandbox audience" />
          </label>
          <details className={s.details}>
            <summary>Signing and access settings</summary>
            <div className={s.row}>
              {['RS256', 'ES256', 'PS256', 'EdDSA'].map(alg =>
                <label key={alg}><input type="checkbox" name="alg" value={alg} defaultChecked={['RS256', 'ES256'].includes(alg)} /> {alg}</label>
              )}
            </div>
            <label className={s.label}>Authorized party (optional)
              <input name="party" maxLength={512} placeholder="Expected azp claim" />
            </label>
            <label className={s.label}>Required scopes (optional)
              <input name="scopes" placeholder="Space-separated scopes" />
            </label>
          </details>
          <p>{ready.issuer_registered
            ? 'Enter all settings again. Saving the same issuer replaces its configuration, including any restrictions.'
            : 'The issuer and audience must match your buyer tokens. RS256 and ES256 are selected by default.'}</p>
          <button type="submit" disabled={busy} className={s.primary}>Save issuer</button>
        </form>
        {ready.issuer_registered && <details className={s.details}>
          <summary>Remove an issuer</summary>
          <form className={s.form} onSubmit={e => {
            e.preventDefault();
            const id = Number(new FormData(e.currentTarget).get('id'));
            if (!window.confirm('Remove sandbox issuer ' + id + '? Tokens signed by it will stop working.')) return;
            run(async () => {
              await api.deleteIssuer(id);
              if (issuerId === id) setIssuerId(undefined);
              setEditing(false);
              await refresh();
            });
          }}>
            <label className={s.label}>Issuer ID from registration
              <input type="number" name="id" min="1" required defaultValue={issuerId} />
            </label>
            <button disabled={busy} className={s.danger}>Remove issuer</button>
          </form>
        </details>}
      </>}
      <p>Call <code>start_purchase</code> with the test item, buyer token and US shipping address. Send each returned action link unchanged to the buyer. Poll <code>get_order</code> until the order completes or fails.</p>
      <section id="test-card" className={s.guide}>
        <strong>Test card and buyer approval</strong>
        <p>Open the buyer link in a browser that supports passkeys. Use only a sandbox card and test code. The buyer reviews and approves the total.</p>
        <div className={s.row}>
          <a className={s.link} href="https://docs.prava.space/api-reference/test-cards" target="_blank" rel="noopener noreferrer">View test cards and code <ArrowUpRight /></a>
          <a className={s.link} href="mailto:contact@pivota.cc?subject=Sandbox%20test%20card%20guide">Ask for help</a>
        </div>
        <details className={s.details}>
          <summary>Link expired or already used?</summary>
          <p>Keep polling the original order and follow only a new action link. If the order is still pending, wait or ask for help with the order ID. Keep keys and buyer links private.</p>
          <p>Start a new test only after confirming the previous order failed. A completed order needs no retry.</p>
        </details>
      </section>
      <div className={s.row}>
        <Link href="/docs?tab=sandbox" target="_blank" rel="noopener" className={s.link}>Purchase example <ArrowUpRight /></Link>
        <button className={s.link} disabled={busy} onClick={() => run(async () => { await refresh(); setChecked(true); })}><RefreshCw /> Check status</button>
      </div>
      {checked && !busy && !ready.test_purchase_completed && <p role="status">No completed sandbox purchase yet.</p>}
      {ready.test_purchase_completed && <p role="status" className={s.success}>A simulated purchase completed for this agent.</p>}
    </>
  );
}
