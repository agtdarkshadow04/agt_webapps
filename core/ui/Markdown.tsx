import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import type { Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { remarkHeadingIds, remarkHtmlAsText } from '../lib/markdown';
import { buttonRowAlignment, buttonStyleOf } from '../lib/markdownButtons';
import type { HastNode } from '../lib/markdownButtons';
import type { CoreTranslations } from '../lib/translations';
import { parseUploadUrl } from '../lib/uploads';
import { safeHttpUrl } from '../lib/urls';

/**
 * The one Markdown renderer (SEC-12). What members write can never load or run scripts:
 *  - raw HTML is never turned into elements: `remarkHtmlAsText` turns every raw-HTML node into plain text, which
 *    React escapes (never add rehype-raw, never use dangerouslySetInnerHTML, SEC-11);
 *  - `urlTransform` keeps only absolute http(s) URLs (SEC-13), this app's exact upload paths `/uploads/<id>.<ext>`
 *    (#9) and same-page `#fragment` links (GFM footnotes), neutralising `javascript:`, `data:` and other relative ones;
 *  - links open in a new tab with `rel="noopener noreferrer"`;
 *  - a link titled `button:primary`, `button:secondary` or `button:subtle` is styled as a button (#34), still an `<a>`
 *    under the same rules; a paragraph of buttons only shows them as a row, aligned as its first button's title says
 *    (`:left`, `:center` or `:right`, #47; centred without one);
 *  - headings get the ids `headingsOf()` of `lib/markdown.ts` lists, for the contents pane;
 *  - footnotes get the reader's own heading and back-link labels;
 *  - images load from their own hosts lazily, with no referrer, and a broken one shows its alt text (plan §5.2).
 */

/**
 * A link within the article, such as GFM's footnote references and back-links: `#` and a fragment of letters, digits,
 * `_`, `-`, `.` and percent-encoded non-ASCII bytes (`%80`–`%FF`, a label such as `café`), nothing else. Encoded ASCII
 * such as `%22` (`"`) stays out.
 */
const isFragment = (value: string) => /^#(?:[\w.-]|%[89A-Fa-f][0-9A-Fa-f])+$/.test(value);

/** An absolute http(s) URL, or exactly one of this app's upload paths (#9); null for anything else. */
const safeUrl = (value: string): string | null => (parseUploadUrl(value) ? value : safeHttpUrl(value));

export const markdownUrlTransform = (value: string): string => isFragment(value) ? value : safeUrl(value) ?? '';

/**
 * An image from an article: one of this app's uploads or an absolute http(s) URL (anything else shows nothing), loaded
 * lazily with no referrer; a broken one shows its alt text in brackets (plan §5.2). Also the article's cover.
 */
export function SafeImage({ src, alt, fallbackAlt, className = 'markdown-image' }: { src?: string; alt?: string; fallbackAlt: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  const safe = typeof src === 'string' ? safeUrl(src) : null;
  if (!safe || failed) {
    return alt ? <span className="markdown-image-fallback">[{alt}]</span> : null;
  }
  return (
    <img
      className={className}
      src={safe}
      alt={alt || fallbackAlt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

/** Rendered Markdown. It looks the same wherever an app shows it: on a page and in a preview. */
export function Markdown({ t, children }: { t: CoreTranslations; children: string }) {
  const components: Components = {
    a: ({ href, title, children: linkChildren, node: _node, ...rest }) => {
      // Footnotes stay on the page, with the attributes GFM gives them (their ids and ARIA labels).
      if (href && isFragment(href)) return <a href={href} {...rest}>{linkChildren}</a>;
      const safe = href ? safeUrl(href) : null;
      if (!safe) return <span>{linkChildren}</span>;
      const style = buttonStyleOf(title);
      const className = style === null ? undefined
        : style === 'subtle' ? 'markdown-button markdown-button-subtle' : `markdown-button button button-${style}`;
      return <a href={safe} className={className} target="_blank" rel="noopener noreferrer">{linkChildren}</a>;
    },
    p: ({ children: paragraphChildren, node }) => {
      const align = buttonRowAlignment(node as HastNode | undefined);
      const className = align === null ? undefined : align === 'center' ? 'markdown-button-row' : `markdown-button-row markdown-button-row-${align}`;
      return <p className={className}>{paragraphChildren}</p>;
    },
    img: ({ src, alt }) => <SafeImage src={typeof src === 'string' ? src : undefined} alt={alt} fallbackAlt={t.markdownImage} />,
  };
  return (
    <div className="article-text">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkHtmlAsText, remarkHeadingIds]}
        remarkRehypeOptions={{ footnoteLabel: t.markdownFootnotes, footnoteBackLabel: t.markdownFootnoteBack }}
        urlTransform={markdownUrlTransform}
        components={components}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
