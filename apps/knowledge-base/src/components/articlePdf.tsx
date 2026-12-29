/**
 * An article as a PDF, made in the browser: html2pdf.js draws the text and cuts the picture into pages. The page loads this
 * file with the first download, because the library is large.
 */
import type { ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import html2pdf from 'html2pdf.js';

/** A4 in millimetres, and how much finer than the screen it is drawn. */
const PAGE = { width: 210, height: 297, margin: 12, scale: 2 };
/** The text size of the page in a PDF, whatever the reader's is. */
const USUAL_SIZE = '100%';

/**
 * Moves what a page would end within to the next page: a line of text, or a whole picture, table or block that the
 * stylesheet keeps together. Going through the text in order, everything before is already in its place.
 */
function keepLinesWhole(container: HTMLElement) {
  const { height } = pageSize().inner.px;
  const origin = container.getBoundingClientRect().top;
  // Two pixels to spare, because the picture rounds.
  const pageAt = (y: number) => Math.floor((y - origin) / height);
  const isCut = ({ top, bottom }: DOMRect) => bottom - top + 2 <= height && pageAt(top) !== pageAt(bottom + 2);
  const moveToNextPage = (node: Element | Text, { top }: DOMRect) => {
    const gap = document.createElement('div');
    gap.style.height = `${height - ((top - origin) % height)}px`;
    node.before(gap);
  };
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node instanceof Element) {
      const rect = node.getBoundingClientRect();
      if (getComputedStyle(node).breakInside === 'avoid' && isCut(rect)) moveToNextPage(node, rect);
    } else if (node instanceof Text) {
      range.selectNodeContents(node);
      const line = [...range.getClientRects()].find(isCut);
      if (!line) continue;
      // The first character of that line. The rest of the text follows as a node of its own, which is next.
      let [start, end] = [0, node.length - 1];
      while (start < end) {
        const middle = Math.floor((start + end) / 2);
        range.setStart(node, middle);
        range.setEnd(node, middle + 1);
        if (range.getBoundingClientRect().bottom >= line.bottom) end = middle;
        else start = middle + 1;
      }
      moveToNextPage(start === 0 ? node : node.splitText(start), line);
    }
  }
}

/**
 * The size of a page as html2pdf.js cuts it. Left to itself, it rounds differently in the browser and in the
 * picture, so that from page to page the two would drift apart, until a line is cut (agt_knowledge_base#115).
 */
function pageSize() {
  const pixels = 96 / 25.4;
  const inner = { width: PAGE.width - 2 * PAGE.margin, height: PAGE.height - 2 * PAGE.margin };
  const ratio = inner.height / inner.width;
  const canvasWidth = Math.floor(Math.ceil(inner.width * pixels) * PAGE.scale);
  return {
    width: PAGE.width, height: PAGE.height, unit: 'mm', k: 72 / 25.4, orientation: 'p',
    inner: { ...inner, ratio, px: { width: Math.floor(inner.width * pixels), height: Math.floor(canvasWidth * ratio) / PAGE.scale } },
  };
}

export async function savePdf(filename: string, title: string, text: ReactNode): Promise<void> {
  // Never on the page itself, where its headings would have the same IDs as the article's.
  const source = document.createElement('section');
  source.className = 'article-pdf';
  const root = createRoot(source);
  flushSync(() => root.render(<><h1>{title}</h1>{text}</>));
  const copy = source.cloneNode(true) as HTMLElement;
  root.unmount();
  // An image that waits until it is on screen would never load.
  copy.querySelectorAll('img').forEach((image) => { image.loading = 'eager'; });
  // The library's types leave these two out.
  const pages: object = { pagebreak: { mode: [] }, pageSize: pageSize() };
  const worker = html2pdf()
    .set({
      margin: PAGE.margin,
      filename,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: {
        backgroundColor: '#ffffff', scale: PAGE.scale, useCORS: true,
        onclone: (cloned: Document) => { cloned.documentElement.style.fontSize = USUAL_SIZE; },
      },
      jsPDF: { format: 'a4', orientation: 'portrait', unit: 'mm' },
    })
    .set(pages)
    .from(copy)
    .toContainer();
  const container: HTMLElement = await worker.get('container');
  // Until an image is there, it takes no room. One that can't load rejects, and is left out.
  await Promise.allSettled([...container.querySelectorAll('img')].map((image) => image.decode()));
  // Measured at the size it is drawn in. The page never shows this, as nothing is painted in between.
  const { style } = document.documentElement;
  const { fontSize } = style;
  style.fontSize = USUAL_SIZE;
  keepLinesWhole(container);
  style.fontSize = fontSize;
  await worker.save();
}
