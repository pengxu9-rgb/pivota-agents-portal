'use client';

import { useEffect, useState } from 'react';
import { operationsFrom, type Operation } from '@/lib/public-operations';

export default function OperationIndex() {
  const [rows, setRows] = useState<Operation[] | null>(null);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(10);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    let active = true;
    fetch('/developers/openapi.json', { credentials: 'omit', redirect: 'error', signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(spec => { if (active) setRows(operationsFrom(spec)); })
      .catch(() => { if (active) setRows([]); })
      .finally(() => clearTimeout(timer));
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, []);

  if (!rows) return <noscript>The searchable index requires JavaScript. The examples and OpenAPI file above are available without it.</noscript>;
  if (!rows.length) return <p role="status">The live index is unavailable. You can still use the examples above or <a href="/developers/openapi.json">open the public definition</a>.</p>;
  const terms = query.toLowerCase().trim().split(/\s+/);
  const matches = rows.filter(row => {
    const text = [row.method, row.path, row.summary].join(' ').toLowerCase();
    return terms.every(term => text.includes(term));
  });

  return (
    <div className="space-y-3">
      <label htmlFor="operation-filter" className="block text-sm font-semibold">Filter by method, path or operation</label>
      <input type="search" id="operation-filter" className="w-full rounded-lg border border-slate-300 px-4 py-3 focus:outline-[var(--portal-accent)]"
        placeholder="Try GET orders" value={query} onChange={e => { setQuery(e.target.value); setLimit(10); }} />
      <div role="status" className="text-sm text-slate-600">{matches.length} of {rows.length} operations</div>
      <div className="divide-y divide-slate-200 border-y border-slate-200">
        {matches.slice(0, limit).map(row => (
          <details key={row.method + row.path} className="py-3">
            <summary className="cursor-pointer text-sm leading-6">
              <code className="mr-2 font-semibold text-[var(--portal-accent)]">{row.method}</code>
              <code>{row.path}</code>
            </summary>
            <dl className="mt-3 grid gap-2 rounded-lg bg-slate-50 p-4 text-sm leading-6 sm:grid-cols-[8rem_1fr]">
              <dt>Operation</dt><dd>{row.summary || row.path}</dd>
              <dt>Parameters</dt><dd>{row.parameters.join(' · ') || 'None listed'}</dd>
              <dt>Request body</dt><dd>{row.body ? 'See schema in OpenAPI' : 'None listed'}</dd>
              <dt>Response codes</dt><dd>{row.responses.join(', ') || 'None listed'}</dd>
            </dl>
          </details>
        ))}
      </div>
      {matches.length > limit && <button type="button" className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-50"
        onClick={() => setLimit(limit + 10)}>Show more operations</button>}
    </div>
  );
}
