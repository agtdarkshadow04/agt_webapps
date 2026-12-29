import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { formatTranslation } from '../lib/translations';
import type { CoreTranslations } from '../lib/translations';
import { HeaderButton } from './HeaderButton';
import { BugIcon, SettingsIcon, UserIcon } from './Icons';
import { NavLink } from './NavLink';
import { NotificationBar } from './NotificationBar';
import { useTooltip } from './useTooltip';

type SignedIn = { name: string; /** Translated. */ role: string; dialog: { id: string; open: boolean }; onOpen: () => void };

/** The Account button: of the signed-in member, or a visitor's way to the sign-in page. */
export type HeaderAccount =
  | SignedIn
  | { signInHref: string; onSignIn: () => void; /** Whether the sign-in page is the one shown. */ current: boolean };

export interface SiteHeaderProps {
  t: CoreTranslations;
  productName: string;
  /** Left out by an app under the AGT's own name. */
  brand?: Brand;
  /** Opens the front page in place. */
  onHome: () => void;
  /** The app's own `HeaderButton`s, before the standard ones. */
  buttons?: ReactNode;
  /** Left out by an app without members, and while the app does not know yet who is signed in. */
  account?: HeaderAccount;
  supportUrl: string;
  settings: { dialog: { id: string; open: boolean }; onOpen: () => void };
}

function AccountButton({ t, account }: { t: CoreTranslations; account: SignedIn }) {
  const { handlers, tooltip, hide } = useTooltip(formatTranslation(t.accountOf, { name: account.name, role: account.role }), account.dialog.open);
  return (
    <button {...handlers} className="header-button account-button" type="button" onClick={() => { hide(); account.onOpen(); }}
      aria-haspopup="dialog" aria-expanded={account.dialog.open} aria-controls={account.dialog.id}>
      <UserIcon />
      {/* No aria-label: the accessible name starts with the visible name and role (WCAG 2.5.3). */}
      <span className="account-button-text">
        <span className="account-button-name">{account.name}</span>
        <span className="account-button-role">{account.role}</span>
      </span>
      <span className="sr-only">{t.account}</span>
      {tooltip}
    </button>
  );
}

/** The name and the logo in the header, of an app that is not under the AGT's own. */
export interface Brand { name: string; logo: string }

interface HeaderFrameProps {
  t: CoreTranslations;
  productName: string;
  brand?: Brand;
  /** Opens the front page. */
  onHome: () => void;
  /** The row of buttons on the right. */
  children: ReactNode;
}

/** The header with the brand, which links home, a row of buttons, and the page's messages directly below. */
export function HeaderFrame({ t, productName, brand, onHome, children }: HeaderFrameProps) {
  const headerRef = useRef<HTMLElement>(null);
  // `--header-height` places what stays below the header while the page scrolls: it wraps and grows with the text size.
  useEffect(() => {
    const header = headerRef.current;
    if (!header) return undefined;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => root.style.setProperty('--header-height', `${header.offsetHeight}px`));
    observer.observe(header);
    return () => { observer.disconnect(); root.style.removeProperty('--header-height'); };
  }, []);

  return (
    <header className="site-header" ref={headerRef}>
      <div className="header-content">
        <NavLink className="brand-lockup" href="/" onNavigate={onHome}>
          <img className="agt-emblem" src={brand?.logo ?? '/AgtOfficialLogo.webp'} alt="" aria-hidden="true" />
          <span className="brand-text">
            <span className="brand-name">{brand?.name ?? t.brandName}</span>
            <span className="product-name">{productName}</span>
            <span className="sr-only">{t.homeLink}</span>
          </span>
        </NavLink>
        <div className="header-actions">{children}</div>
      </div>
      <div className="header-divider" />
      <NotificationBar t={t} />
    </header>
  );
}

/**
 * The header of every public page: the app's own buttons first, and always last Account, Bug report and Settings, in
 * this order.
 */
export function SiteHeader({ t, productName, brand, onHome, buttons, account, supportUrl, settings }: SiteHeaderProps) {
  return (
    <HeaderFrame t={t} productName={productName} brand={brand} onHome={onHome}>
      {buttons}
      {account && ('name' in account ? (
        <AccountButton t={t} account={account} />
      ) : (
        <HeaderButton className="account-button" icon={<UserIcon />} label={t.signIn} href={account.signInHref}
          onNavigate={account.onSignIn} current={account.current} />
      ))}
      <HeaderButton className="bug-link" icon={<BugIcon />} label={t.reportBug} href={supportUrl} />
      <HeaderButton className="settings-button" icon={<SettingsIcon />} label={t.settings} dialog={settings.dialog} onClick={settings.onOpen} />
    </HeaderFrame>
  );
}
