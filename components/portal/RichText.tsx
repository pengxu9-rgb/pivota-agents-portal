import { Fragment } from 'react';

const CODE = '[overflow-wrap:anywhere] rounded bg-white px-1.5 py-1 font-mono text-xs text-[var(--portal-fg)]';

/** Text with `code` spans, as the shared docs files write it. */
export default function RichText({ text }: { text: string }) {
  return <>{text.split('`').map((part, i) => (i % 2 ? <code key={i} className={CODE}>{part}</code> : <Fragment key={i}>{part}</Fragment>))}</>;
}
