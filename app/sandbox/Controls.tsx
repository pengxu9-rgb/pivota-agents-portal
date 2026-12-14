import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Check, Copy, Eye, EyeOff, PackageSearch, Play } from 'lucide-react';
import { SANDBOX_BROWSER_SEARCH } from '@/lib/features';
import { merchGuide, offlinePreview, previewDescription, starter } from '@/lib/developer-journey';
import { SANDBOX_ITEM_CURL, SANDBOX_SEARCH_CURL, SANDBOX_SEARCH_QUERY, searchSandbox, checkoutExample, type CheckoutExample } from '@/lib/sandbox-search';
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

export function CatalogTest({ secret, onSearch }: { secret?: string; onSearch: () => void }) {
  const [pasted, setPasted] = useState('');
  const [result, setResult] = useState<Awaited<ReturnType<typeof searchSandbox>> | null>(null);
  const [error, setError] = useState<{ action: 'search' | 'item'; message: string }>();
  const [example, setExample] = useState<CheckoutExample | null>();
  const [pending, setPending] = useState<'search' | 'item'>();
  const [retry, setRetry] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function run(action: 'search' | 'item') {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(action);
    setError(undefined);
    setRetry(false);
    if (action === 'search') setResult(null);
    else setExample(undefined);
    const key = secret || pasted.trim();
    setPasted('');
    try {
      const onRetry = () => setRetry(true);
      if (action === 'search') {
        const found = await searchSandbox(key, controller.signal, onRetry);
        setResult(found);
        onSearch();
      } else {
        setExample(await checkoutExample(key, controller.signal, onRetry));
      }
    } catch (e) {
      setError({ action, message: e instanceof Error ? e.message : 'Unable to run the test. Try again later.' });
    } finally {
      setPending(undefined);
      request.current = null;
    }
  }

  return (
    <>
      <p>Search for “{SANDBOX_SEARCH_QUERY}” or find a verified US test item. A buyer token is only needed at checkout.</p>
      {SANDBOX_BROWSER_SEARCH && (
        <>
          {!secret && <label className={s.label}>Saved test key
            <input type="password" autoComplete="off" placeholder="ak_test_…" value={pasted}
              onChange={e => setPasted(e.target.value)} disabled={!!pending} />
          </label>}
          <div className={s.row}>
            <button className={s.primary} disabled={!!pending || !(secret || pasted.trim())} onClick={() => run('search')}>
              <Play /> {pending === 'search' ? 'Searching…' : 'Run test search'}
            </button>
            <button className={s.button} disabled={!!pending || !(secret || pasted.trim())} onClick={() => run('item')}>
              <PackageSearch /> {pending === 'item' ? 'Checking…' : 'Find test item'}
            </button>
          </div>
          {pending && <p role="status">{retry ? 'The first request timed out. Retrying once…' : 'The first request can take up to 45 seconds.'}</p>}
          {result && <div role="status" className={s.success}>
            <strong>{result.count} {result.count === 1 ? 'product' : 'products'} returned from the sandbox</strong>
            <p>First match · {result.firstTitle}</p>
          </div>}
          {example && <div className={s.item} role="status">
            <strong>{example.title} · ${(example.item.expected_unit_price_minor / 100).toFixed(2)} USD</strong>
            <p>{example.variant} · One item before shipping and tax</p>
            <details className={s.details}>
              <summary>View checkout fields</summary>
              <pre>{JSON.stringify(example.item, null, 2)}</pre>
              <CopyButton label="checkout fields" value={JSON.stringify(example.item, null, 2)} />
            </details>
            <p>Use these fields in <code>start_purchase</code> with your test buyer. Verify the price and stock again before submission.</p>
          </div>}
          {error && <p role="alert" className={s.error}>{error.message}</p>}
          {(example === null || error?.action === 'item') && <div className={s.guide} role="status">
            <strong>{example === null ? 'No test item is currently verified' : 'Preview checkout offline'}</strong>
            <p>Try again later or download the <a href={starter} target="_blank" rel="noopener noreferrer" className={s.link}>Node.js starter <ArrowUpRight /></a> and run a preview.</p>
            <pre>{offlinePreview}</pre>
            <p>{previewDescription}</p>
          </div>}
        </>
      )}
      <a href={merchGuide} className={s.link} target="_blank" rel="noopener noreferrer">Compare offers with MerchPaz <ArrowUpRight /></a>
      <details className={s.details} open={!SANDBOX_BROWSER_SEARCH || error?.action === 'search'}>
        <summary>Run in your terminal</summary>
        <p>Set <code>SANDBOX_AGENT_KEY</code> to your test key locally. The command you copy contains only the variable name.</p>
        <pre>{SANDBOX_SEARCH_CURL}</pre>
        <CopyButton value={SANDBOX_SEARCH_CURL} label="search command" />
        <p>Look for products in the result and <code>result._meta.sandbox</code> set to <code>true</code>.</p>
        <p>Find test item</p>
        <pre>{SANDBOX_ITEM_CURL}</pre>
        <CopyButton value={SANDBOX_ITEM_CURL} label="test item command" />
        <p>Use a row from <code>examples</code> only if <code>sandbox</code> is true. If the request fails or the list is empty, stop and try the offline preview instead.</p>
      </details>
    </>
  );
}
