'use client';

import { useEffect, useState } from 'react';
import { fetchPublishedTerms, GoLiveError, type PublishedTerms as Published } from '@/lib/go-live-api';
import { TermsText } from '@/lib/partner-terms-view';
import s from '../../sandbox/sandbox.module.css';

export default function PublishedTerms({ version }: { version: string }) {
  const [terms, setTerms] = useState<Published | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    fetchPublishedTerms(version).then(
      found => { if (live) setTerms(found); },
      e => {
        if (!live) return;
        setError(e instanceof GoLiveError && e.code === 'not_found'
          ? 'There is no published version of the partner terms with this name.'
          : 'Could not load the partner terms. Refresh to try again.');
      });
    return () => { live = false; };
  }, [version]);

  return <div className={s.page}>
    {error && <div role="alert" className={s.warning}><span>{error}</span></div>}
    {!terms ? (!error && <p role="status">Loading the partner terms…</p>) : <article aria-label="Pivota Partner Terms">
      <TermsText text={terms.text} />
      <p className={s.info}>Version <code>{terms.version}</code>. This text does not change: a new text is published
        as a new version. SHA-256 of this text: <code style={{ overflowWrap: 'anywhere' }}>{terms.sha256}</code></p>
    </article>}
  </div>;
}
