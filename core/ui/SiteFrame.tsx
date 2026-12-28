import type { ReactNode } from 'react';
import { MaintenanceNotice } from './MaintenanceNotice';
import { SiteFooter } from './SiteFooter';
import type { FooterEntry } from './SiteFooter';
import { SiteHeader } from './SiteHeader';
import type { SiteHeaderProps } from './SiteHeader';

/** Where Bug report and Support lead when the app's `site.supportUrl` is not an http(s) address. */
const AGT_SUPPORT_URL = 'https://www.nms-agt.com/support';

interface SiteFrameProps extends Omit<SiteHeaderProps, 'supportUrl'> {
  supportUrl: string | null;
  /** The app's own entries in the footer, after the AGT links. */
  footerEntries?: FooterEntry[];
  /** Names the view shown, such as its address: the footer closes when it changes. */
  view: string;
  /** The page. */
  children: ReactNode;
  /** The open dialogs, outside the page area. */
  dialogs?: ReactNode;
}

/** The frame of every public page of an AGT app: the skip link, the header, the page area and the footer. */
export function SiteFrame({ supportUrl, footerEntries, view, children, dialogs, ...header }: SiteFrameProps) {
  const support = supportUrl ?? AGT_SUPPORT_URL;
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">{header.t.skipToContent}</a>
      <SiteHeader {...header} supportUrl={support} />
      <MaintenanceNotice text={header.t.maintenanceNotice} />
      <main id="main-content" className="main-content">{children}</main>
      <SiteFooter t={header.t} supportUrl={support} entries={footerEntries} view={view} />
      {dialogs}
    </div>
  );
}
