import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// Node's TypeScript loader needs the extension Next normally resolves for us.
const hooks = registerHooks({
  resolve(name, context, next) {
    return next(name.startsWith('./') && !/\.[a-z]+$/.test(name) ? `${name}.ts` : name, context);
  },
});
const md = await import('../lib/partner-terms-markdown.ts');
const { AcceptForm, TermsText } = await import('../lib/partner-terms-view.ts');
hooks.deregister();

// The real 2026-12-17 text, exactly as the backend serves it (GET /partner-terms/2026-12-17, routes/agent_go_live.py).
const backend = JSON.parse(readFileSync(new URL('./fixtures/go-live-backend.json', import.meta.url), 'utf8'));
const REAL = backend._terms.public_copy.text;

const html = text => renderToStaticMarkup(h(TermsText, { text }));

test('the real terms render as headings, paragraphs, bullets, bold, code and our two kinds of link', () => {
  const out = html(REAL);
  assert.equal((out.match(/<h2 /g) || []).length, 1, 'the one # title');
  assert.equal((out.match(/<h3>/g) || []).length, 12, 'the twelve ## sections');
  assert.ok(out.includes('<li>'), 'the - bullets');
  assert.ok(out.includes('<strong>CARVANAUT LIMITED</strong>'));
  assert.ok(out.includes('<code>consent_version</code>'));
  const hrefs = [...out.matchAll(/href="([^"]*)"/g)].map(m => m[1]);
  assert.deepEqual([...new Set(hrefs)].sort(), [
    'https://pivota.cc/agenpaz/privacy/pilot-2026-11-29', 'mailto:support@pivota.cc']);
  assert.ok(!out.includes('**') && !out.includes('](') && !out.includes('## '), 'no markdown syntax left showing');
});

test('the bold section 11 and 12 notice is the text\'s line 7, shown again above the box', () => {
  const notice = md.noticeOf(md.parseTerms(REAL));
  assert.equal(notice, REAL.split('\n')[6].replace(/^\*\*|\*\*$/g, ''));
  assert.match(notice, /^Section 11 limits liability .* Section 12 gives Hong Kong courts exclusive jurisdiction\.$/);
});

test('HTML in the text is shown as text, never markup', () => {
  const out = html('# <script>alert(1)</script>\n\nA <img src=x onerror=alert(1)> and **<b>bold</b>** & `<i>`\n'
    + '\n- <a href="https://evil.example">x</a>\n');
  assert.ok(!/<script|<img|<b>|<i>|<a href="https:\/\/evil/.test(out), out);
  assert.ok(out.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(out.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(out.includes('<strong>&lt;b&gt;bold&lt;/b&gt;</strong>') && out.includes('&amp;'));
  assert.ok(out.includes('<code>&lt;i&gt;</code>'));
});

test('only https://pivota.cc/... and mailto:support@pivota.cc are links; any other link is its text alone', () => {
  const allowed = ['https://pivota.cc/agenpaz/terms', 'https://pivota.cc/', 'mailto:support@pivota.cc'];
  const refused = [
    'javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'http://pivota.cc/x', 'https://pivota.cc.evil.example/x',
    'https://evil.example/https://pivota.cc/', 'https://user@pivota.cc/x', 'https://pivota.cc:8443/x',
    'https://www.pivota.cc/x', 'mailto:someone@pivota.cc', 'mailto:support@pivota.cc?subject=x', '//pivota.cc/x',
    'https://pivota.cc/ x', 'https://pivota.cc/\\@evil.example', 'https://PIVOTA.cc/x',
  ];
  assert.equal(md.allowedHref('data:text/html,<script>alert(1)</script>'), null);
  for (const href of allowed) {
    assert.ok(md.allowedHref(href), href);
    assert.ok(html(`[ours](${href})`).includes(`href="${href.replace(/&/g, '&amp;')}"`), href);
  }
  for (const href of refused) {
    assert.equal(md.allowedHref(href), null, href);
    if (href.includes(')')) continue;  // a ")" ends a markdown link: its target is cut there (still refused)
    const out = html(`See [the page](${href}) now.`);
    assert.ok(!out.includes('<a'), href);
    assert.ok(out.includes('See the page now.'), `${href}: ${out}`);
  }
  assert.ok(html('[a site](https://pivota.cc/x)').includes('rel="noopener noreferrer"'));
});

function form(props) {
  return renderToStaticMarkup(h(AcceptForm, {
    version: '2026-12-17', notice: 'Section 11 limits liability.', name: '', checked: false, busy: false,
    onName() {}, onChecked() {}, onAccept() {}, ...props,
  }));
}

const button = out => out.match(/<button[^>]*>Accept<\/button>/)[0];

test('Accept stays disabled until the box is ticked and the business legal name is filled', () => {
  const start = form({});
  assert.ok(button(start).includes('disabled'), 'nothing done');
  assert.ok(!/type="checkbox"[^>]*checked/.test(start), 'the box starts unticked');
  assert.ok(start.includes('I am authorized to bind [business legal name] and agree on its behalf to the Pivota '
    + 'Partner Terms, version 2026-12-17.'));
  assert.ok(start.includes('<strong>Section 11 limits liability.</strong>'), 'the notice sits above the box');
  assert.ok(button(form({ checked: true })).includes('disabled'), 'ticked, no name');
  assert.ok(button(form({ checked: true, name: '   ' })).includes('disabled'), 'ticked, a blank name');
  assert.ok(button(form({ name: 'Example Partner Ltd' })).includes('disabled'), 'named, not ticked');
  assert.ok(button(form({ checked: true, name: 'Example Partner Ltd', busy: true })).includes('disabled'), 'sending');
  const ready = form({ checked: true, name: 'Example Partner Ltd' });
  assert.ok(!button(ready).includes('disabled'), 'ticked and named');
  assert.ok(ready.includes('I am authorized to bind Example Partner Ltd and agree on its behalf to the Pivota Partner '
    + 'Terms, version 2026-12-17.'));
  assert.ok(ready.includes('required=""') && ready.includes('maxLength="200"'), 'the name is required, 200 at most');
  assert.equal(md.acceptReady(true, 'Example‮Partner'), false, 'a bidi override is not a name');
  assert.equal(md.acceptReady(true, 'x'.repeat(201)), false);
  assert.equal(md.acceptReady(true, ' Example Partner Ltd '), true);
});
