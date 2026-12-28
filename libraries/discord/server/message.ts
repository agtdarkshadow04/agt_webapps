/**
 * What Discord gets of a message (DSC-3). An app describes a message in plain words; the text is made literal and cut to
 * Discord's limits, links are built on `site.publicUrl`, and nothing can mention anyone.
 */

export interface DiscordMessage {
  /** What it is about, linked to `link`. Without one the message carries the site's title instead. */
  title?: string;
  /** Plain text. An app puts in only what everyone who reads the channel may know (DSC-3). */
  text: string;
  /** The link below the text: its words, and a path of the site such as `/?page=review`. It is never cut. */
  link: { label: string; path: string };
  /** An uploaded image (`/uploads/…`) or an `https:` address; anything else is left out. */
  image?: string | null;
  /** Short facts below the text, side by side unless `inline` is false. One without a value is left out. */
  fields?: { name: string; value: string; inline?: boolean }[];
}

const lengthOf = (text: string) => [...text].length;

const cut = (text: string, max: number) => {
  const characters = [...text];
  return characters.length <= max ? text : `${characters.slice(0, max - 1).join('')}…`;
};

/**
 * Discord Markdown made literal: a backslash before every character it could read as formatting, and before the dot
 * of a leading `1.` (an ordered list), so text members typed never adds bold, links, headings, mentions or lists.
 */
export const escapeDiscordMarkdown = (text: string): string => text
  .replace(/[\\*_~`|>[\]()#<:@-]/g, (character) => `\\${character}`)
  .replace(/^(\s*\d+)\./gm, '$1\\.');

/** Escaped text cut to at most `max` characters, never inside an escape sequence; a cut text ends with `…`. */
export function cutEscaped(escaped: string, max: number): string {
  if (lengthOf(escaped) <= max) return escaped;
  let length = 0;
  let text = '';
  for (const unit of escaped.match(/\\[\s\S]|[\s\S]/gu) ?? []) {
    length += lengthOf(unit);
    if (length > max - 1) break;
    text += unit;
  }
  return `${text}…`;
}

const literal = (text: string, max: number) => cutEscaped(escapeDiscordMarkdown(text), max);

/** A link target Discord Markdown reads whole: parentheses percent-encoded. */
const markdownLinkTarget = (url: string): string => url.replace(/\(/g, '%28').replace(/\)/g, '%29');

function absoluteImageUrl(url: string, publicUrl: string): string | null {
  if (/^\/uploads\/[A-Za-z0-9-]+\.[a-z]+$/.test(url)) return `${publicUrl}${url}`;
  return /^https:\/\//i.test(url) ? url : null;
}

/** Where a message comes from. */
export interface MessageSite { publicUrl: string; title: string }

/** The body of the request: one embed, and no mentions, ever (`allowed_mentions`). */
export function discordPayload(message: DiscordMessage, site: MessageSite): Record<string, unknown> {
  const url = `${site.publicUrl}${message.link.path}`;
  // Discord refuses a description over 4096 characters: the text gives way, the link stays whole.
  const link = `\n\n[${message.link.label}](${markdownLinkTarget(url)})`;
  const image = message.image ? absoluteImageUrl(message.image, site.publicUrl) : null;
  const fields = (message.fields ?? []).filter(({ value }) => value.trim() !== '')
    .map(({ name, value, inline = true }) => ({ name, value: literal(value, 1024), inline }));
  return {
    allowed_mentions: { parse: [] },
    embeds: [{
      ...(message.title === undefined ? { title: cut(site.title, 256) } : { title: literal(message.title, 256), url }),
      description: `${literal(message.text, Math.max(1, 4096 - lengthOf(link)))}${link}`,
      ...(fields.length > 0 ? { fields } : {}),
      ...(image ? { image: { url: image } } : {}),
      ...(message.title === undefined ? {} : { footer: { text: cut(site.title, 2048) } }),
    }],
  };
}

/** The Discord tab's test message (DSC-5). */
export const testPayload = (webhook: string, site: MessageSite): Record<string, unknown> => ({
  allowed_mentions: { parse: [] },
  embeds: [{
    title: cut(`${site.title}: test message`, 256),
    url: site.publicUrl,
    description: `The webhook "${escapeDiscordMarkdown(webhook)}" works.`,
  }],
});
