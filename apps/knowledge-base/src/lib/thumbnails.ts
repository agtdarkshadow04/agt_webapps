/** Thumbnails: their size, the part of an image they show, and the images of a text to choose from. */
import { parseUploadUrl } from '@agt/core/lib/uploads';

/** Twice as wide as a card on most screens. */
export const THUMBNAIL = { width: 640, height: 360 } as const;

/** The largest centred part of an image that has a thumbnail's shape. */
export function thumbnailArea(width: number, height: number): { x: number; y: number; width: number; height: number } {
  const scale = Math.min(width / THUMBNAIL.width, height / THUMBNAIL.height);
  const part = { width: Math.round(THUMBNAIL.width * scale), height: Math.round(THUMBNAIL.height * scale) };
  return { x: Math.floor((width - part.width) / 2), y: Math.floor((height - part.height) / 2), ...part };
}

export interface TextImage { id: string; url: string; alt: string }

/** The uploaded images that a Markdown text shows, each once. */
export function imagesIn(text: string): TextImage[] {
  const images = new Map<string, TextImage>();
  for (const [, alt, url] of text.matchAll(/!\[((?:[^\]\\]|\\.)*)\]\(\s*<?(\/uploads\/[\w.-]+)/g)) {
    const id = parseUploadUrl(url)?.id;
    if (id && !images.has(id)) images.set(id, { id, url, alt: alt.replace(/\\(.)/g, '$1').trim() });
  }
  return [...images.values()];
}
