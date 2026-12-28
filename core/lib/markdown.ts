import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';

/**
 * Reading Markdown without React: the parser every part of an app uses, raw HTML as text (SEC-12), and the headings of a
 * text with the ids `ui/Markdown.tsx` gives them, so a list of contents always matches the page.
 */

/** A Markdown syntax tree node, as far as an app reads it. */
export interface MarkdownNode {
  type: string;
  value?: string;
  alt?: string | null;
  url?: string;
  depth?: number;
  /** Where the node is in the text; missing on nodes made from others. */
  position?: { start: { offset?: number } };
  data?: { hProperties?: Record<string, unknown> };
  children?: MarkdownNode[];
}

/** A heading of a text, in its order on the page. */
export interface Heading {
  /** 1 to 6. */
  depth: number;
  text: string;
  /** The id of the heading's element. */
  id: string;
  /** Where the heading starts in the text, in UTF-16 units, as a text area counts. */
  start: number;
}

const PHRASING_PARENTS = new Set(['paragraph', 'heading', 'emphasis', 'strong', 'delete', 'link', 'linkReference', 'tableCell']);

function showHtmlAsText(node: MarkdownNode) {
  if (!node.children) return;
  const phrasing = PHRASING_PARENTS.has(node.type);
  node.children = node.children.map((child) => {
    if (child.type !== 'html') {
      showHtmlAsText(child);
      return child;
    }
    const text: MarkdownNode = { type: 'text', value: child.value ?? '' };
    return phrasing ? text : { type: 'paragraph', children: [text] };
  });
}

/** Turns every raw HTML node into plain text, so that no element is ever made from it. */
export const remarkHtmlAsText = () => (tree: MarkdownNode) => showHtmlAsText(tree);

const textOf = (node: MarkdownNode): string =>
  node.type === 'break' ? ' '
    : node.type === 'footnoteReference' ? ''
      : node.value ?? node.alt ?? (node.children ?? []).map(textOf).join('');

/** Letters, digits and hyphens of any language; the prefix keeps an article's ids apart from the page's own. */
const slugOf = (text: string) =>
  `section-${text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s-]/gu, '').trim().replace(/[\s-]+/g, '-') || 'heading'}`;

/** Gives each heading of a tree its id, unique within the text, and lists them. Headings in footnotes are left out. */
function markHeadings(tree: MarkdownNode): Heading[] {
  const headings: Heading[] = [];
  const taken = new Set<string>();
  const visit = (node: MarkdownNode) => {
    if (node.type === 'footnoteDefinition') return;
    if (node.type !== 'heading') {
      node.children?.forEach(visit);
      return;
    }
    const text = textOf(node).replace(/\s+/g, ' ').trim();
    if (!text) return;
    const slug = slugOf(text);
    let id = slug;
    for (let count = 2; taken.has(id); count += 1) id = `${slug}-${count}`;
    taken.add(id);
    node.data = { ...node.data, hProperties: { ...node.data?.hProperties, id } };
    headings.push({ depth: node.depth ?? 1, text, id, start: node.position?.start.offset ?? 0 });
  };
  visit(tree);
  return headings;
}

/** Gives the headings of a rendered text the ids `headingsOf()` lists. After `remarkHtmlAsText`. */
export const remarkHeadingIds = () => (tree: MarkdownNode) => { markHeadings(tree); };

const parser = unified().use(remarkParse).use(remarkGfm);

/** The syntax tree of a text, from the parser the page is rendered with. */
export const parseMarkdown = (markdown: string): MarkdownNode => parser.parse(markdown) as MarkdownNode;

/** The headings of a text, in order, with the ids they have on the page. */
export function headingsOf(markdown: string): Heading[] {
  const tree = parseMarkdown(markdown);
  showHtmlAsText(tree);
  return markHeadings(tree);
}
