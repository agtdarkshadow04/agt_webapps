import { downloadBlob } from '@agt/core/lib/download';
import type { ExportableArticle } from './articleMarkdown';

/**
 * **Download as Markdown** (#33): one article as a `.md` file, built in the browser from what the reader already has,
 * with upload links absolute on `site.publicUrl` or this page's origin, as the bulk export writes them. The serializer
 * (with `yaml`) is loaded on the first download, so reading pages do not carry it.
 */
export async function downloadArticleMarkdown(article: ExportableArticle, publicUrl: string | null) {
  const { articleFileName, articleToMarkdown, exportBase } = await import('./articleMarkdown');
  const text = articleToMarkdown(article, exportBase(publicUrl, window.location.origin));
  downloadBlob(new Blob([text], { type: 'text/markdown;charset=utf-8' }), articleFileName(article));
}
