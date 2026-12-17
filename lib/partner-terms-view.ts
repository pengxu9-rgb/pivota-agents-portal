// The partner terms drawn as React elements (createElement, never innerHTML: every character of the text is escaped
// by React), and the owner's acceptance form. Used by the Go live page and the public copy (/partner-terms/<version>).
import { createElement as h, type ReactNode } from 'react';
import {
  acceptReady, authorityStatement, parseTerms, type Block, type Inline,
} from './partner-terms-markdown';

function inline(nodes: Inline[]): ReactNode[] {
  return nodes.map(node => {
    switch (node.kind) {
      case 'text':
        return node.text;
      case 'code':
        return h('code', null, node.text);
      case 'strong':
        return h('strong', null, ...inline(node.children));
      case 'link':
        return node.href.startsWith('mailto:')
          ? h('a', { href: node.href }, ...inline(node.children))
          : h('a', { href: node.href, target: '_blank', rel: 'noopener noreferrer' }, ...inline(node.children));
    }
  });
}

function block(node: Block): ReactNode {
  switch (node.kind) {
    case 'h1':
      return h('h2', { className: 'partner-terms-title' }, ...inline(node.children));
    case 'h2':
      return h('h3', null, ...inline(node.children));
    case 'p':
      return h('p', null, ...inline(node.children));
    case 'ul':
      return h('ul', null, ...node.items.map(item => h('li', null, ...inline(item))));
  }
}

export function TermsText({ text }: { text: string }) {
  return h('div', { className: 'partner-terms-text' }, ...parseTerms(text).map(block));
}

export type AcceptFormProps = {
  version: string;
  notice: string | null;
  name: string;
  checked: boolean;
  busy: boolean;
  onName: (value: string) => void;
  onChecked: (value: boolean) => void;
  onAccept: () => void;
};

/** The owner names the business, ticks the authority statement (unticked to start), then Accept. Accept stays
 * disabled until the box is ticked and the name is filled. */
export function AcceptForm(props: AcceptFormProps) {
  const ready = acceptReady(props.checked, props.name);
  return h('form', {
    className: 'partner-terms-accept',
    onSubmit: (e: { preventDefault: () => void }) => {
      e.preventDefault();
      if (ready && !props.busy) props.onAccept();
    },
  },
  props.notice ? h('p', { className: 'partner-terms-notice' }, h('strong', null, props.notice)) : null,
  h('label', { htmlFor: 'partner-terms-legal-name' }, 'Business legal name'),
  h('input', {
    id: 'partner-terms-legal-name', name: 'business_legal_name', type: 'text', required: true, maxLength: 200,
    autoComplete: 'organization', value: props.name,
    onChange: (e: { target: { value: string } }) => props.onName(e.target.value),
  }),
  h('label', { className: 'partner-terms-authority' },
    h('input', {
      id: 'partner-terms-authorized', name: 'authorized', type: 'checkbox', checked: props.checked,
      onChange: (e: { target: { checked: boolean } }) => props.onChecked(e.target.checked),
    }),
    ' ',
    authorityStatement(props.name, props.version)),
  h('button', { type: 'submit', disabled: !ready || props.busy }, 'Accept'));
}
