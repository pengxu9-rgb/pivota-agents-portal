// The partner terms' markdown, read into plain data for lib/partner-terms-view.ts to draw as React elements (never
// innerHTML). Exactly the syntax the terms use: "# " and "## " headings, "- " bullets, paragraphs, **bold**,
// `code` and [text](url) links. Anything else is shown as the characters it is. A link is kept only when it points at
// https://pivota.cc/... or is mailto:support@pivota.cc; any other link is shown as its text alone, without the URL.

export type Inline =
  | { kind: 'text'; text: string }
  | { kind: 'strong'; children: Inline[] }
  | { kind: 'code'; text: string }
  | { kind: 'link'; href: string; children: Inline[] };

export type Block =
  | { kind: 'h1'; children: Inline[] }
  | { kind: 'h2'; children: Inline[] }
  | { kind: 'p'; children: Inline[] }
  | { kind: 'ul'; items: Inline[][] };

const SUPPORT_MAIL = 'mailto:support@pivota.cc';
const SITE_PREFIX = 'https://pivota.cc/';
const MAX_DEPTH = 3;

/** The link target to draw, or null when it is not one of ours (then only its text is shown). */
export function allowedHref(raw: string): string | null {
  if (raw === SUPPORT_MAIL) return raw;
  if (!raw.startsWith(SITE_PREFIX) || /[\s\\\u0000-\u001f\u007f]/.test(raw)) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.hostname !== 'pivota.cc' || url.port || url.username || url.password) {
    return null;
  }
  return url.href;
}

export function plainText(nodes: Inline[]): string {
  return nodes.map(n => (n.kind === 'text' || n.kind === 'code' ? n.text : plainText(n.children))).join('');
}

export function parseInline(src: string, depth = 0): Inline[] {
  const out: Inline[] = [];
  let buffer = '';
  const flush = () => {
    if (buffer) out.push({ kind: 'text', text: buffer });
    buffer = '';
  };
  let i = 0;
  while (i < src.length) {
    if (depth < MAX_DEPTH && src.startsWith('**', i)) {
      const end = src.indexOf('**', i + 2);
      if (end > i + 2) {
        flush();
        out.push({ kind: 'strong', children: parseInline(src.slice(i + 2, end), depth + 1) });
        i = end + 2;
        continue;
      }
    }
    if (src[i] === '`') {
      const end = src.indexOf('`', i + 1);
      if (end > i + 1) {
        flush();
        out.push({ kind: 'code', text: src.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }
    if (depth < MAX_DEPTH && src[i] === '[') {
      const middle = src.indexOf('](', i + 1);
      const end = middle > i + 1 ? src.indexOf(')', middle + 2) : -1;
      if (end > middle + 2) {
        const label = parseInline(src.slice(i + 1, middle), depth + 1);
        const href = allowedHref(src.slice(middle + 2, end));
        flush();
        out.push(href ? { kind: 'link', href, children: label } : { kind: 'text', text: plainText(label) });
        i = end + 1;
        continue;
      }
    }
    buffer += src[i];
    i += 1;
  }
  flush();
  return out;
}

export function parseTerms(text: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let list: Inline[][] | null = null;
  const endParagraph = () => {
    if (paragraph.length) blocks.push({ kind: 'p', children: parseInline(paragraph.join(' ')) });
    paragraph = [];
  };
  const endList = () => {
    if (list) blocks.push({ kind: 'ul', items: list });
    list = null;
  };
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (line.startsWith('## ')) {
      endParagraph();
      endList();
      blocks.push({ kind: 'h2', children: parseInline(line.slice(3)) });
    } else if (line.startsWith('# ')) {
      endParagraph();
      endList();
      blocks.push({ kind: 'h1', children: parseInline(line.slice(2)) });
    } else if (line.startsWith('- ')) {
      endParagraph();
      (list ??= []).push(parseInline(line.slice(2)));
    } else if (line.trim() === '') {
      endParagraph();
      endList();
    } else {
      endList();
      paragraph.push(line);
    }
  }
  endParagraph();
  endList();
  return blocks;
}

/** The terms' bold notice paragraph (2026-12-17: the section 11 and 12 notice, its line 7): the first paragraph that
 * is wholly bold. Shown again above the acceptance box. */
export function noticeOf(blocks: Block[]): string | null {
  for (const block of blocks) {
    if (block.kind === 'p' && block.children.length === 1 && block.children[0].kind === 'strong') {
      return plainText(block.children);
    }
  }
  return null;
}

/** The business legal name as it is sent: outer spaces trimmed; null when blank, over 200 characters, or holding a
 * control or format character (the backend refuses those too). */
export function legalName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  if (!name || name.length > 200 || /[\p{Cc}\p{Cf}]/u.test(name)) return null;
  return name;
}

export function acceptReady(checked: boolean, name: string): boolean {
  return checked && legalName(name) !== null;
}

export function authorityStatement(name: string, version: string): string {
  return `I am authorized to bind ${legalName(name) ?? '[business legal name]'} and agree on its behalf to the `
    + `Pivota Partner Terms, version ${version}.`;
}
