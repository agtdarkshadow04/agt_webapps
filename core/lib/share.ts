/** Links that share a page: plain ones, built in the browser. The server contacts nothing, and no other site's script loads. */

export const SHARE_TARGETS = ['x', 'reddit', 'facebook', 'bluesky'] as const;
export type ShareTarget = (typeof SHARE_TARGETS)[number];

/** The base of absolute links to this site: `site.publicUrl` when it is set, else the page's own origin. */
export const siteBase = (publicUrl: string | null, origin: string): string => (publicUrl || origin).replace(/\/+$/, '');

/** The share form of `target` with the page's title and address. */
export function shareUrl(target: ShareTarget, title: string, url: string): string {
  switch (target) {
    case 'x': return `https://x.com/intent/tweet?${new URLSearchParams({ text: title, url })}`;
    case 'reddit': return `https://www.reddit.com/submit?${new URLSearchParams({ url, title })}`;
    case 'facebook': return `https://www.facebook.com/sharer/sharer.php?${new URLSearchParams({ u: url })}`;
    case 'bluesky': return `https://bsky.app/intent/compose?${new URLSearchParams({ text: `${title} ${url}` })}`;
  }
}
