import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Eye, EyeOff, Play } from 'lucide-react';
import { SANDBOX_BROWSER_SEARCH } from '@/lib/features';
import { SANDBOX_SEARCH_CURL, SANDBOX_SEARCH_QUERY, searchSandbox } from '@/lib/sandbox-search';
import s from './sandbox.module.css';

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [state, setState] = useState('Copy');
  useEffect(() => {
    if (state === 'Copy') return;
    const reset = setTimeout(() => setState('Copy'), 2400);
    return () => clearTimeout(reset);
  }, [state]);
  return (
    <button type="button" aria-label={'Copy ' + label} className={s.button} onClick={async () => {
      try {
        await navigator.clipboard.writeText(value);
        setState('Copied');
      } catch {
        setState('Copy failed');
      }
    }}>
      {state === 'Copied' ? <Check /> : <Copy />} <span aria-live="polite">{state}</span>
    </button>
  );
}

export function Secret({ value, dismiss }: { value: string; dismiss: () => void }) {
  const [shown, setShown] = useState(false);
  return (
    <div className={s.secret}>
      <p>Save this test key now. You can’t retrieve it after leaving this page.</p>
      <div className={s.credential}>
        <code className={shown ? undefined : s.masked}>{shown ? value : value.slice(0, 10) + '••••••'}</code>
        <button className={s.link} aria-label={shown ? 'Hide test key' : 'Reveal test key'} onClick={() => setShown(!shown)}>
          {shown ? <EyeOff /> : <Eye />}
        </button>
        <CopyButton label="test key" value={value} />
      </div>
      <button className={s.link} onClick={dismiss}>I’ve saved it. Clear key</button>
    </div>
  );
}

export function CatalogTest({ secret }: { secret?: string }) {
  const [pasted, setPasted] = useState('');
  const [result, setResult] = useState<Awaited<ReturnType<typeof searchSandbox>> | null>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function search() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setError('');
    setResult(null);
    const key = secret || pasted.trim();
    setPasted('');
    try {
      setResult(await searchSandbox(key, controller.signal));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to run the test. Try the terminal command.');
    } finally {
      setPending(false);
      request.current = null;
    }
  }

  return (
    <>
      <p>Search for “{SANDBOX_SEARCH_QUERY}” in the US catalog. No buyer token is needed.</p>
      {SANDBOX_BROWSER_SEARCH && (
        <>
          {!secret && <label className={s.label}>Saved test key
            <input type="password" autoComplete="off" placeholder="ak_test_…" value={pasted}
              onChange={e => setPasted(e.target.value)} disabled={pending} />
          </label>}
          <button className={s.primary} disabled={pending || !(secret || pasted.trim())} onClick={search}>
            <Play /> {pending ? 'Searching…' : 'Run test search'}
          </button>
          {result && <div role="status" className={s.success}>
            <strong>{result.count} {result.count === 1 ? 'product' : 'products'} returned from the sandbox</strong>
            <p>First match · {result.firstTitle}</p>
          </div>}
          {error && <p role="alert" className={s.error}>{error}</p>}
        </>
      )}
      <details className={s.details} open={!SANDBOX_BROWSER_SEARCH || !!error}>
        <summary>Run in your terminal</summary>
        <p>Set <code>SANDBOX_AGENT_KEY</code> to your test key locally. The command you copy contains only the variable name.</p>
        <pre>{SANDBOX_SEARCH_CURL}</pre>
        <CopyButton value={SANDBOX_SEARCH_CURL} label="search command" />
        <p>Look for products in the result and <code>result._meta.sandbox</code> set to <code>true</code>.</p>
      </details>
    </>
  );
}
