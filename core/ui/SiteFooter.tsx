import { Fragment, useEffect, useRef, useState } from 'react';
import { formatTranslation } from '../lib/translations';
import type { CoreTranslations } from '../lib/translations';
import { ChevronDownIcon, ChevronUpIcon } from './Icons';

/** One of the app's own entries after the AGT links: an address of the app, one of another site (it opens a new tab), or a button that opens a dialog. */
export type FooterEntry =
  | { label: string; href: string; /** The media type of a feed. */ type?: string }
  | { label: string; dialog: { id: string; open: boolean }; onClick: () => void };

export interface SiteFooterProps {
  t: CoreTranslations;
  supportUrl: string;
  entries?: FooterEntry[];
  /** Names the view shown: the footer closes when it changes. */
  view: string;
}

/**
 * The AGT Links bar of every AGT app: a tab at the bottom of the window that opens the ten AGT links, then the app's own
 * entries and the copyright line. It starts closed on every view. Escape closes it, and so does focus that moves to the
 * page, so it never hides what is focused (WCAG 2.4.11).
 */
export function SiteFooter({ t, supportUrl, entries = [], view }: SiteFooterProps) {
  const [open, setOpen] = useState(false);
  const footerRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => setOpen(false), [view]);

  useEffect(() => {
    if (!open) return undefined;
    const keyDown = (event: KeyboardEvent) => {
      // Escape belongs to an open dialog first. One that has just closed itself has called `preventDefault()`.
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
      event.preventDefault();
      setOpen(false);
      toggleRef.current?.focus();
    };
    const focusIn = (event: FocusEvent) => {
      const target = event.target as Element;
      if (!footerRef.current?.contains(target) && !target.closest('[aria-modal="true"]')) setOpen(false);
    };
    document.addEventListener('keydown', keyDown);
    document.addEventListener('focusin', focusIn);
    return () => {
      document.removeEventListener('keydown', keyDown);
      document.removeEventListener('focusin', focusIn);
    };
  }, [open]);

  const agtLinks = [
    { href: 'https://www.nms-agt.com/', label: t.home },
    { href: 'https://www.nms-agt.com/about-the-agt', label: t.about },
    { href: 'https://www.nms-agt.com/team', label: t.team },
    { href: 'https://www.nms-agt.com/contribute', label: t.contribute },
    { href: 'https://www.nms-agt.com/agt-galactic-archives', label: t.galacticArchives },
    { href: 'https://www.nms-agt.com/engage', label: t.engage },
    { href: 'https://www.nms-agt.com/agt-navi', label: t.agtNavi },
    { href: 'https://www.nms-agt.com/terms', label: t.terms },
    { href: supportUrl, label: t.support },
    { href: 'https://www.nms-agt.com/terms/copyright', label: t.copyright },
  ];
  const separator = <span className="footer-separator" aria-hidden="true">|</span>;

  return (
    <footer className="site-footer" ref={footerRef}>
      <div className={open ? 'footer-panel is-open' : 'footer-panel'}>
        <button ref={toggleRef} className="footer-toggle" type="button" aria-expanded={open} aria-controls="site-footer-body"
          title={open ? t.hideAgtLinks : t.showAgtLinks} onClick={() => setOpen(!open)}>
          <span>{open ? t.closeAgtLinks : t.agtLinks}</span>
          {open ? <ChevronDownIcon className="footer-toggle-icon" /> : <ChevronUpIcon className="footer-toggle-icon" />}
        </button>
        <div className="footer-body" id="site-footer-body" inert={!open}>
          <nav className="footer-links" aria-label={t.footerLinks}>
            {agtLinks.map((link, index) => (
              <Fragment key={link.href}>
                {index > 0 && separator}
                <a href={link.href} target="_blank" rel="noopener noreferrer">{link.label}</a>
              </Fragment>
            ))}
            {entries.map((entry) => (
              <Fragment key={entry.label}>
                {separator}
                {'href' in entry ? (
                  <a href={entry.href} type={entry.type} {...(/^https?:/.test(entry.href) && { target: '_blank', rel: 'noopener noreferrer' })}>{entry.label}</a>
                ) : (
                  <button className="footer-link-button" type="button" onClick={entry.onClick} aria-haspopup="dialog"
                    aria-expanded={entry.dialog.open} aria-controls={entry.dialog.id}>{entry.label}</button>
                )}
              </Fragment>
            ))}
          </nav>
          <p className="footer-copyright">{formatTranslation(t.copyrightNotice, { year: new Date().getFullYear() })}</p>
        </div>
      </div>
    </footer>
  );
}
