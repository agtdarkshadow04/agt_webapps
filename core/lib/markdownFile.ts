/** Articles as Markdown files: the links to this site's images made absolute, so they work outside it, and a file's name. */
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { parseUploadUrl } from './uploads';

interface MdNode {
  type: string;
  url?: string;
  position?: { start: { offset?: number }; end: { offset?: number } };
  children?: MdNode[];
}

const parser = unified().use(remarkParse).use(remarkGfm);
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Rewrites the destinations of the links, images and reference definitions whose URL `map` returns a new value for,
 * where the source writes that URL as it is (between `](` or `]:` and an optional `<`). Code, text and every other
 * URL stay byte for byte as they are.
 */
export function rewriteLinkUrls(body: string, map: (url: string) => string | null): string {
  const edits: { at: number; length: number; text: string }[] = [];
  const visit = (node: MdNode) => {
    if ((node.type === 'link' || node.type === 'image' || node.type === 'definition') && typeof node.url === 'string') {
      const next = map(node.url);
      // A link's destination comes after its label, which may hold an image with the same URL ("click to enlarge"):
      // search from the end of the label, not from the link's start.
      const start = node.type === 'link' && node.children?.length
        ? node.children[node.children.length - 1].position?.end.offset
        : node.position?.start.offset;
      const end = node.position?.end.offset;
      if (next !== null && start !== undefined && end !== undefined) {
        const source = body.slice(start, end);
        const lead = node.type === 'definition' ? '\\]:[ \\t]*\\n?[ \\t]*<?' : '\\]\\([ \\t]*\\n?[ \\t]*<?';
        const match = new RegExp(`${lead}(${escapeRegExp(node.url)})`).exec(source);
        const at = match ? start + match.index + match[0].length - node.url.length : -1;
        // A second edit at the same place would cut into the first one's result.
        if (match && !edits.some((edit) => edit.at === at)) edits.push({ at, length: node.url.length, text: next });
      }
    }
    for (const child of node.children ?? []) visit(child);
  };
  visit(parser.parse(body) as MdNode);
  let result = body;
  for (const edit of edits.sort((a, b) => b.at - a.at)) {
    result = `${result.slice(0, edit.at)}${edit.text}${result.slice(edit.at + edit.length)}`;
  }
  return result;
}

/** This app's upload paths as absolute links on `base`. */
export const absoluteUploadLinks = (body: string, base: string): string =>
  rewriteLinkUrls(body, (url) => (parseUploadUrl(url) ? `${base}${url}` : null));

/** The name of an article's file, without its extension: its title in small letters, or its ID if none of them is Latin. */
export function fileSlug({ id, title }: { id: string; title: string }): string {
  const slug = title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
  return slug || `article-${id.slice(0, 8)}`;
}
