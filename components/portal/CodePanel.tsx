'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

export default function CodePanel({
  code,
  language,
}: {
  code: string;
  language?: string;
}) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setStatus('copied');
      window.setTimeout(() => setStatus('idle'), 1800);
    } catch {
      setStatus('manual');
    }
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-950">
      <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
        <span className="text-xs font-medium uppercase tracking-[0.16em] text-slate-400">
          {language ?? 'Code'}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/5"
        >
          {status === 'copied' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          <span aria-live="polite">{status === 'copied' ? 'Copied' : status === 'manual' ? 'Select code to copy' : 'Copy'}</span>
        </button>
      </div>
      <pre className="portal-scrollbar overflow-x-auto px-4 py-4 text-sm leading-6 text-slate-100">
        <code className={status === 'manual' ? 'select-all' : undefined}>{code}</code>
      </pre>
    </div>
  );
}
