/** The addresses in an article's text that are different in the suite. Everything else stays as it was written. */
import { headingsOf, parseMarkdown } from '@agt/core/lib/markdown';
import type { MarkdownNode } from '@agt/core/lib/markdown';

const IMAGE = /^(https?:\/\/[^/?#]+)?\/api\/images\/([0-9a-f-]{36})$/i;

/** The addresses that 3.x gave an article's headings, with the ones they have now. */
function headingAddresses(body: string): Map<string, string> {
  const addresses = new Map<string, string>();
  const counts = new Map<string, number>();
  for (const { depth, text, id } of headingsOf(body)) {
    if (depth > 4) continue;
    const base = text.replace(/[*_`[\]]/g, '').toLowerCase().trim().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s+/g, '-').replace(/-+/g, '-') || 'section';
    const count = (counts.get(base) ?? 0) + 1;
    counts.set(base, count);
    addresses.set(`#${count === 1 ? base : `${base}-${count}`}`, `#${id}`);
  }
  return addresses;
}

const decoded = (url: string): string => {
  try {
    return decodeURIComponent(url);
  } catch {
    return url;
  }
};

export interface MovedText {
  body: string;
  /** Links to this site without its address, which the suite shows as plain text. None once `site` is given. */
  linksWithoutSite: number;
}

/** `imagePath` gives the new address of an image that exists. `site` is the address of the site, without a `/` at its end. */
export function moveText(body: string, imagePath: (id: string) => string | null, site: string | null): MovedText {
  const headings = headingAddresses(body);
  const changes: { at: number; length: number; url: string }[] = [];
  let linksWithoutSite = 0;

  const newUrl = (url: string): string => {
    const image = IMAGE.exec(url);
    if (image) {
      const path = imagePath(image[2].toLowerCase());
      return path === null ? url : `${image[1] ?? ''}${path}`;
    }
    if (url.startsWith('#')) return headings.get(decoded(url)) ?? url;
    if (!/^(\/(?![/\\])|\?)/.test(url)) return url;
    if (site === null) {
      linksWithoutSite += 1;
      return url;
    }
    return `${site}${url.startsWith('/') ? '' : '/'}${url}`;
  };

  const visit = (node: MarkdownNode & { position?: { start: { offset?: number }; end?: { offset?: number } } }) => {
    if (node.url) {
      const url = newUrl(node.url);
      const start = node.position?.start.offset;
      const end = node.position?.end?.offset;
      if (url !== node.url && start !== undefined && end !== undefined) {
        // The address is what comes last in a link, except for its title.
        const at = body.slice(start, end).lastIndexOf(node.url);
        if (at >= 0) changes.push({ at: start + at, length: node.url.length, url });
      }
    }
    node.children?.forEach(visit);
  };
  visit(parseMarkdown(body));

  let moved = body;
  for (const { at, length, url } of changes.sort((a, b) => b.at - a.at)) moved = moved.slice(0, at) + url + moved.slice(at + length);
  return { body: moved, linksWithoutSite };
}
