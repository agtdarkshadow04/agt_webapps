/** An Atom feed (RFC 4287) of what an app has published. Readers and bots fetch it; the server sends nothing anywhere. */

/** How many entries a feed has: the most recently published ones. */
export const ATOM_ENTRIES = 50;

/** One published thing. Its text is escaped here, so the app passes it as it is. */
export interface AtomEntry {
  /** A UUID. */
  id: string;
  title: string;
  /** Its page's address in the app, such as `?article=<id>`. */
  href: string;
  publishedAt: string;
  updatedAt: string;
  author: string;
  categories: string[];
  summary?: string;
  /** The text, as plain text. */
  content: string;
}

interface AtomFeed {
  title: string;
  /** The product's name. */
  generator: string;
  /** `site.publicUrl`, without a trailing slash: every link in a feed is absolute. */
  publicUrl: string;
  /** The feed's own path. */
  path: string;
  /** Newest first. */
  entries: AtomEntry[];
}

/** Text as XML character data: the five special characters escaped, and characters XML 1.0 forbids dropped. */
export function xmlText(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** The feed's XML. */
export function atomFeed({ title, generator, publicUrl, path, entries }: AtomFeed): string {
  const home = `${publicUrl}/`;
  const updated = entries.map((entry) => entry.updatedAt).sort().at(-1) ?? new Date().toISOString();
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="en">',
    `  <id>${xmlText(home)}</id>`,
    `  <title type="text">${xmlText(title)}</title>`,
    `  <updated>${xmlText(updated)}</updated>`,
    `  <link rel="alternate" type="text/html" href="${xmlText(home)}"/>`,
    `  <link rel="self" type="application/atom+xml" href="${xmlText(publicUrl + path)}"/>`,
    `  <generator>${xmlText(generator)}</generator>`,
    ...entries.map((entry) => [
      '  <entry>',
      `    <id>urn:uuid:${entry.id}</id>`,
      `    <title type="text">${xmlText(entry.title)}</title>`,
      `    <link rel="alternate" type="text/html" href="${xmlText(home + entry.href)}"/>`,
      `    <published>${xmlText(entry.publishedAt)}</published>`,
      `    <updated>${xmlText(entry.updatedAt)}</updated>`,
      `    <author><name>${xmlText(entry.author)}</name></author>`,
      ...entry.categories.map((category) => `    <category term="${xmlText(category)}"/>`),
      ...(entry.summary === undefined ? [] : [`    <summary type="text">${xmlText(entry.summary)}</summary>`]),
      `    <content type="text">${xmlText(entry.content)}</content>`,
      '  </entry>',
    ].join('\n')),
    '</feed>',
    '',
  ].join('\n');
}
