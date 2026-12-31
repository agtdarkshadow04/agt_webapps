import { useEffect, useState } from 'react';
import { agtAccounts, agtSignIn } from '@agt/agt-sign-in/ui/agtAccount';
import { resolveTimeZone } from '@agt/core/lib/displaySettings';
import { defaultPublicSettings } from '@agt/core/lib/publicSettings';
import { formatTranslation } from '@agt/core/lib/translations';
import { safeHttpUrl } from '@agt/core/lib/urls';
import { HeaderButton } from '@agt/core/ui/HeaderButton';
import { BookmarkIcon, CakeIcon } from '@agt/core/ui/Icons';
import { MemberAccount } from '@agt/core/ui/MemberAccount';
import { MyImagesPage } from '@agt/core/ui/MyImagesPage';
import { NavLink } from '@agt/core/ui/NavLink';
import { SettingsDialog, SettingsField } from '@agt/core/ui/SettingsDialog';
import { SignInPage } from '@agt/core/ui/SignInPage';
import { SiteFrame } from '@agt/core/ui/SiteFrame';
import type { HeaderAccount } from '@agt/core/ui/SiteHeader';
import { useDisplaySettings } from '@agt/core/ui/useDisplaySettings';
import { useMemberSession } from '@agt/core/ui/useMemberSession';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { usePublicSettings } from '@agt/core/ui/usePublicSettings';
import { useView } from '@agt/core/ui/useView';
import { Anthem } from './components/Anthem';
import { BookmarksDialog } from './components/BookmarksDialog';
import { CalendarPage } from './components/CalendarPage';
import { EventPage } from './components/EventPage';
import { ChangeLogDialog, HolidaysDialog } from './components/ListDialogs';
import { useBookmarks } from './components/useBookmarks';
import type { PublicSettings } from './lib/api';
import { withoutLegacyIds } from './lib/bookmarks';
import { listEvents } from './lib/eventApi';
import { EVERY_EVENT } from './lib/eventSearch';
import { isLegacyEventId } from './lib/events';
import type { EventSummary } from './lib/events';
import { HOME, viewFromSearch, viewHref } from './lib/pages';
import type { View } from './lib/pages';
import { settingsStore } from './lib/settings';
import { getTranslations } from './translations';

const DEFAULT_PUBLIC_SETTINGS: PublicSettings = { ...defaultPublicSettings('AGT Event Calendar'), iam: { signIn: false }, glyphToolUrl: '' };

/** The public site: the core's frame around the page that the address names. */
function App() {
  const [settings, setSettings] = useDisplaySettings(settingsStore);
  const publicSettings = usePublicSettings(DEFAULT_PUBLIC_SETTINGS);
  /** Undefined until the server has said who is signed in, null for a visitor. */
  const [member, setMember] = useMemberSession();
  const { view, visit, navigation } = useView<View>({ fromSearch: viewFromSearch, toHref: viewHref });
  const [showSettings, setShowSettings] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [list, setList] = useState<'bookmarks' | 'holidays' | 'changes' | null>(null);
  const bookmarks = useBookmarks();
  /** Kept while the reader opens an event, so that Back finds the month as it was. */
  const [events, setEvents] = useState<EventSummary[] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const notices = usePageNotices();
  const t = getTranslations(settings.locale);
  const { locale } = settings;
  const timeZone = resolveTimeZone(settings.timeZone);
  const iamUrl = safeHttpUrl(publicSettings.iam.url ?? '');

  useEffect(() => { document.title = publicSettings.siteTitle || t.productName; }, [publicSettings.siteTitle, t.productName]);

  // Signed in already, such as after Back: there is nothing to do on the sign-in page.
  useEffect(() => {
    if (member && view.kind === 'login') navigation.replace(HOME);
  }, [member, view, navigation]);

  // Each visit of the calendar looks for new events, and so do the bookmarks.
  const needsEvents = view.kind === 'home' || list === 'bookmarks';
  useEffect(() => {
    if (!needsEvents) return undefined;
    const controller = new AbortController();
    listEvents(controller.signal).then((found) => {
      setEvents(found);
      setFailure(null);
      if (bookmarks.ids.some(isLegacyEventId)) bookmarks.change((ids) => withoutLegacyIds(ids, found));
    })
      .catch((error: unknown) => { if (!controller.signal.aborted) setFailure(error); });
    return () => controller.abort();
  }, [needsEvents]);

  const openHome = () => navigation.open(HOME);
  const openSignIn = () => navigation.open({ kind: 'login' });
  const toggleBookmark = (id: string) => {
    const has = bookmarks.ids.includes(id);
    if (!bookmarks.change((ids) => (has ? ids.filter((one) => one !== id) : [...ids, id]))) notices.show('error', t.bookmarksSaveError);
    else notices.show('success', has ? t.bookmarkRemoved : t.bookmarkAdded);
  };
  const toolbar = {
    pinned: settings.pinToolbar === true,
    onPin: (pinned: boolean) => setSettings(({ pinToolbar: _was, ...rest }) => (pinned ? { ...rest, pinToolbar: true } : rest)),
  };

  let account: HeaderAccount | undefined;
  if (member) {
    account = {
      name: member.displayName, role: t[`role.${member.role}`],
      dialog: { id: 'account-dialog', open: showAccount }, onOpen: () => setShowAccount(true),
    };
  } else if (member === null) {
    account = { signInHref: viewHref({ kind: 'login' }), onSignIn: openSignIn, current: view.kind === 'login' };
  }

  function page() {
    switch (view.kind) {
      case 'home':
        return (
          <CalendarPage t={t} locale={locale} timeZone={timeZone} month={view.month} filters={view.filters} events={events} failure={failure} {...toolbar}
            // A month is not a page of its own: Back leaves the calendar, not each month.
            onMonth={(month) => navigation.replace({ ...view, month })} onFilters={(filters) => navigation.open({ ...view, filters })}
            onOpen={(id) => navigation.open({ kind: 'event', id })} />
        );
      case 'event':
        return (
          <EventPage key={visit} t={t} locale={locale} timeZone={timeZone} id={view.id} {...toolbar}
            glyphTool={safeHttpUrl(publicSettings.glyphToolUrl)} publicUrl={publicSettings.publicUrl}
            isBookmarked={(id) => bookmarks.ids.includes(id)} onBookmark={toggleBookmark}
            onFound={(id) => navigation.replace({ kind: 'event', id })} onHome={openHome}
            onMonth={(month) => navigation.open({ kind: 'home', month, filters: EVERY_EVENT })} />
        );
      case 'login':
        return (
          <SignInPage t={t} productName={t.productName} rememberMe={publicSettings.rememberMe.enabled}
            otherAccounts={publicSettings.iam.signIn ? [agtSignIn(t, iamUrl)] : []}
            onSignedIn={(signedIn) => {
              setMember(signedIn);
              openHome();
              notices.show('success', formatTranslation(t.signedInAs, { name: signedIn.displayName }));
            }} />
        );
      default:
    }
    // The member's images.
    if (member === undefined) return <p className="loading-note" role="status">{t.loading}</p>;
    if (member === null) {
      return (
        <section className="state-panel" aria-labelledby="members-only">
          <h1 id="members-only">{t.membersOnly}</h1>
          <p>{t.signInForImages}</p>
          <p><NavLink className="back-link" href={viewHref({ kind: 'login' })} onNavigate={openSignIn}>{t.signIn}</NavLink></p>
        </section>
      );
    }
    return <MyImagesPage t={t} locale={locale} offsetMinutes={timeZone.offsetMinutes} useLabel={() => t.imageUse} />;
  }

  return (
    <SiteFrame t={t} productName={t.productName} onHome={openHome} account={account} view={viewHref(view)}
      buttons={(
        <>
          <HeaderButton icon={<BookmarkIcon />} label={t.bookmarks} dialog={{ id: 'bookmarks-dialog', open: list === 'bookmarks' }} onClick={() => setList('bookmarks')} />
          <HeaderButton icon={<CakeIcon />} label={t.nationalHolidays} dialog={{ id: 'holidays-dialog', open: list === 'holidays' }} onClick={() => setList('holidays')} />
        </>
      )}
      footerEntries={[{ label: t.changeLog, dialog: { id: 'change-log-dialog', open: list === 'changes' }, onClick: () => setList('changes') }]}
      supportUrl={safeHttpUrl(publicSettings.supportUrl)}
      settings={{ dialog: { id: 'settings-dialog', open: showSettings }, onOpen: () => setShowSettings(true) }}
      dialogs={(
        <>
          <MemberAccount t={t} id="account-dialog" member={member} open={showAccount} onClose={() => setShowAccount(false)} onMember={setMember}
            roleName={({ role }) => t[`role.${role}`]} securityLevels={false} otherAccounts={agtAccounts(t, iamUrl)}>
            {publicSettings.uploads.membersManage && (
              <NavLink href={viewHref({ kind: 'images' })} onNavigate={() => { setShowAccount(false); navigation.open({ kind: 'images' }); }}>{t.myImages}</NavLink>
            )}
          </MemberAccount>
          {list === 'bookmarks' && (
            <BookmarksDialog t={t} locale={locale} offsetMinutes={timeZone.offsetMinutes} bookmarks={bookmarks} events={events} failure={failure}
              onOpen={(id) => { setList(null); navigation.open({ kind: 'event', id }); }} onClose={() => setList(null)} />
          )}
          {list === 'holidays' && <HolidaysDialog t={t} locale={locale} onClose={() => setList(null)} />}
          {list === 'changes' && <ChangeLogDialog t={t} locale={locale} onClose={() => setList(null)} />}
          {settings.anthem === 'unmute' && <Anthem />}
          {showSettings && (
            <SettingsDialog t={t} productName={t.productName} store={settingsStore} settings={settings} onChange={setSettings} onClose={() => setShowSettings(false)}>
              <SettingsField label={t.agtAnthem} help={t.anthemHelp}>
                <select value={settings.anthem ?? 'mute'}
                  onChange={(event) => setSettings(({ anthem: _was, ...rest }) => (event.target.value === 'unmute' ? { ...rest, anthem: 'unmute' } : rest))}>
                  <option value="mute">{t.muteDefault}</option>
                  <option value="unmute">{t.unmute}</option>
                </select>
              </SettingsField>
            </SettingsDialog>
          )}
        </>
      )}>
      {page()}
    </SiteFrame>
  );
}

export default App;
