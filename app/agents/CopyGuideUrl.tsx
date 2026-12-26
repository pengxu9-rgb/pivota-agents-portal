'use client';

import { Check, Copy } from 'lucide-react';
import { useState } from 'react';

export default function CopyGuideUrl({ url }: { url: string }) {
  const [result, setResult] = useState<'idle' | 'copied' | 'manual'>('idle');

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setResult('copied');
      window.setTimeout(() => setResult('idle'), 2200);
    } catch {
      setResult('manual');
    }
  }

  return (
    <>
      <button type="button" onClick={copy} aria-live="polite"
        className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[var(--portal-accent)] px-3 text-sm font-medium text-white hover:bg-[var(--portal-accent-strong)]">
        {result === 'copied' ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
        {result === 'copied' ? 'URL copied' : 'Copy guide URL'}
      </button>
      {result === 'manual' && (
        <p className="w-full text-sm" role="status">Copy the URL manually <code className="select-all break-all">{url}</code></p>
      )}
    </>
  );
}
