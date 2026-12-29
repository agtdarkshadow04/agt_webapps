import { SHARE_TARGETS, shareUrl, siteBase } from '../lib/share';
import type { ShareTarget } from '../lib/share';
import { formatTranslation } from '../lib/translations';
import type { CoreTranslations } from '../lib/translations';
import { ExternalLinkIcon, ShareIcon } from './Icons';
import { usePageNotices } from './usePageNotices';

const TARGET_NAMES: Record<ShareTarget, 'shareX' | 'shareReddit' | 'shareFacebook' | 'shareBluesky'> = {
  x: 'shareX', reddit: 'shareReddit', facebook: 'shareFacebook', bluesky: 'shareBluesky',
};

interface ShareLinksProps {
  t: CoreTranslations;
  title: string;
  /** The article's address on this site, such as `?article=<id>`. */
  href: string;
  /** Whether visitors can read it. If not, there are no links to other sites. */
  isPublic: boolean;
  /** `site.publicUrl`; the page's own origin without it. */
  publicUrl: string | null;
}

/** After an article's text: links to other sites' share forms, Copy link, and the browser's own share menu if it has one. */
export function ShareLinks({ t, title, href, isPublic, publicUrl }: ShareLinksProps) {
  const notices = usePageNotices();
  const url = `${siteBase(publicUrl, window.location.origin)}/${href}`;

  async function copy() {
    notices.clear();
    try {
      await navigator.clipboard.writeText(url);
      notices.show('success', t.linkCopied);
    } catch {
      notices.show('error', formatTranslation(t.linkCopyFailed, { url }));
    }
  }

  return (
    <section className="share-links" aria-labelledby="share-heading">
      <h2 id="share-heading"><ShareIcon /> {t.shareHeading}</h2>
      {!isPublic && <p className="field-help">{t.shareRestricted}</p>}
      <ul>
        {isPublic && SHARE_TARGETS.map((target) => (
          <li key={target}>
            <a className="button button-secondary" href={shareUrl(target, title, url)} target="_blank" rel="noopener noreferrer"
              title={formatTranslation(t.shareOn, { site: t[TARGET_NAMES[target]] })}>
              {t[TARGET_NAMES[target]]}
              <ExternalLinkIcon />
              <span className="sr-only">{` (${t.opensInNewTab})`}</span>
            </a>
          </li>
        ))}
        <li>
          <button className="button button-secondary" type="button" onClick={() => void copy()}>{t.copyLink}</button>
        </li>
        {typeof navigator.share === 'function' && (
          <li>
            {/* It rejects when the reader closes the menu without sharing. */}
            <button className="button button-secondary" type="button" onClick={() => void navigator.share({ title, url }).catch(() => undefined)}>{t.shareWith}</button>
          </li>
        )}
      </ul>
    </section>
  );
}
