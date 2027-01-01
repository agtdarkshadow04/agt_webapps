import { useCallback, useEffect, useRef, useState } from 'react';
import { agtAccounts, agtSignIn } from '@agt/agt-sign-in/ui/agtAccount';
import { resolveTimeZone } from '@agt/core/lib/displaySettings';
import { defaultPublicSettings } from '@agt/core/lib/publicSettings';
import { formatTranslation } from '@agt/core/lib/translations';
import { safeHttpUrl } from '@agt/core/lib/urls';
import { DraftsPage } from '@agt/core/ui/DraftsPage';
import { HeaderButton } from '@agt/core/ui/HeaderButton';
import { CalendarIcon, ChartIcon, DocumentIcon, HistoryIcon, PenIcon, UndoIcon } from '@agt/core/ui/Icons';
import { MemberAccount } from '@agt/core/ui/MemberAccount';
import { MyImagesPage } from '@agt/core/ui/MyImagesPage';
import { NavLink } from '@agt/core/ui/NavLink';
import { SettingsDialog } from '@agt/core/ui/SettingsDialog';
import { SignInPage } from '@agt/core/ui/SignInPage';
import type { FooterEntry } from '@agt/core/ui/SiteFooter';
import { SiteFrame } from '@agt/core/ui/SiteFrame';
import type { HeaderAccount } from '@agt/core/ui/SiteHeader';
import { useDisplaySettings } from '@agt/core/ui/useDisplaySettings';
import { useDraftCount } from '@agt/core/ui/useDraftCount';
import { useMemberSession } from '@agt/core/ui/useMemberSession';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { usePublicSettings } from '@agt/core/ui/usePublicSettings';
import { useView } from '@agt/core/ui/useView';
import { BRAND } from './brand';
import { LogList } from './components/LogList';
import { LogPage } from './components/LogPage';
import { StatsDialog } from './components/StatsDialog';
import { Timeline } from './components/Timeline';
import { WritePage } from './components/WritePage';
import type { PublicSettings } from './lib/api';
import { EVERY_LOG, isMembersOnly, namePageOf } from './lib/logSearch';
import type { LogFilters, NamePage } from './lib/logSearch';
import type { LogCounts } from './lib/logs';
import { HOME, MY_LOGS, NOT_SUBMITTED, SENT_BACK, nameView, viewFromSearch, viewHref } from './lib/pages';
import type { View } from './lib/pages';
import { settingsStore } from './lib/settings';
import { getLogCounts } from './lib/writingApi';
import { getTranslations } from './translations';

const DEFAULT_PUBLIC_SETTINGS: PublicSettings = {
  ...defaultPublicSettings('HTF Operations Log'), iam: { signIn: false }, historyAppUrl: '', htfUrl: '', maintainerName: '', maintainerUrl: '',
};

/** The public site: the core's frame around the page that the address names. */
function App() {
  const [settings, setSettings] = useDisplaySettings(settingsStore);
  const publicSettings = usePublicSettings(DEFAULT_PUBLIC_SETTINGS);
  /** Undefined until the server has said who is signed in, null for a visitor. */
  const [member, setMember] = useMemberSession();
  const { view, visit, navigation } = useView<View>({ fromSearch: viewFromSearch, toHref: viewHref, onLeave: () => setShowStats(false) });
  /** What waits for the member. */
  const [counts, setCounts] = useState<LogCounts | null>(null);
  const drafts = useDraftCount(member?.id ?? null, visit);
  /** Where a visitor wanted to go before signing in. */
  const afterSignIn = useRef<View>(HOME);
  const [showStats, setShowStats] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const notices = usePageNotices();
  const t = getTranslations(settings.locale);
  const { locale } = settings;
  const { offsetMinutes } = resolveTimeZone(settings.timeZone);
  const historyAppUrl = safeHttpUrl(publicSettings.historyAppUrl);
  const iamUrl = safeHttpUrl(publicSettings.iam.url ?? '');

  useEffect(() => { document.title = publicSettings.siteTitle || t.productName; }, [publicSettings.siteTitle, t.productName]);

  // Signed in already, such as after Back: there is nothing to do on the sign-in page.
  useEffect(() => {
    if (member && view.kind === 'login') navigation.replace(HOME);
  }, [member, view, navigation]);

  const refreshCounts = useCallback(() => {
    if (!member) setCounts(null);
    // Without them, the buttons only lack their numbers.
    else getLogCounts().then(setCounts).catch(() => {});
  }, [member]);
  useEffect(refreshCounts, [refreshCounts]);

  const openHome = () => navigation.open(HOME);
  const openLog = (id: string) => navigation.open({ kind: 'log', id });
  const openLogs = (filters: LogFilters) => navigation.open({ kind: 'home', filters });
  const openName = (page: NamePage) => navigation.open(nameView(page));
  // `?page=stats` opens the statistics over the archive.
  const statsOpen = showStats || view.kind === 'stats';
  const closeStats = () => {
    setShowStats(false);
    if (view.kind === 'stats') navigation.replace(HOME);
  };
  const openSignIn = (then: View = HOME) => {
    afterSignIn.current = then;
    navigation.open({ kind: 'login' });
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
    account = { signInHref: viewHref({ kind: 'login' }), onSignIn: () => openSignIn(), current: view.kind === 'login' };
  }

  /** What a page for members shows until a member is signed in. */
  function memberGate(text: string) {
    if (member === undefined) return <p className="loading-note" role="status">{t.loading}</p>;
    return (
      <section className="state-panel" aria-labelledby="members-only">
        <h1 id="members-only">{t.membersOnly}</h1>
        <p>{text}</p>
        <p><NavLink className="back-link" href={viewHref({ kind: 'login' })} onNavigate={() => openSignIn(view)}>{t.signIn}</NavLink></p>
      </section>
    );
  }

  function page() {
    switch (view.kind) {
      case 'home':
      case 'stats': {
        const filters = view.kind === 'home' ? view.filters : EVERY_LOG;
        if (!member && isMembersOnly(filters)) return memberGate(t.writingSignIn);
        const named = namePageOf(filters);
        return (
          <LogList key={named ? `${named.kind} ${named.name}` : 'all'} t={t} locale={locale} filters={filters} {...toolbar}
            isMember={Boolean(member)} toReview={counts?.review ?? null}
            onFilters={openLogs} onOpen={openLog} onName={openName} />
        );
      }
      case 'timeline':
        return <Timeline t={t} locale={locale} onOpen={openLog} />;
      case 'log':
        return (
          <LogPage key={view.id} t={t} locale={locale} offsetMinutes={offsetMinutes} id={view.id} member={member} {...toolbar} onHome={openHome} onName={openName}
            historyAppUrl={historyAppUrl} publicUrl={publicSettings.publicUrl}
            onEdit={() => navigation.open({ kind: 'write', id: view.id })} onChanged={refreshCounts}
            onDeleted={() => { navigation.open(MY_LOGS); notices.show('success', t.logDeleted); }} />
        );
      case 'write':
        if (!member) return memberGate(t.writingSignIn);
        return (
          // A new log keeps its form when its first save changes the address.
          <WritePage key={visit} t={t} locale={locale} id={view.id} member={member} maxImageBytes={publicSettings.uploads.maxImageBytes} {...toolbar}
            onCreated={(id) => { if (navigation.isCurrent(visit)) navigation.replace({ kind: 'write', id }); }} onChanged={refreshCounts} onDrafts={drafts.recount}
            onLeave={(id, message) => {
              navigation.open(id ? { kind: 'log', id } : HOME);
              if (message) notices.show('success', message);
            }} />
        );
      case 'drafts':
        if (!member) return memberGate(t.writingSignIn);
        return (
          <DraftsPage key={visit} t={t} locale={locale} offsetMinutes={offsetMinutes} onChanged={drafts.recount}
            href={({ target }) => viewHref({ kind: 'write', id: target && target.id })}
            onOpen={({ target }) => navigation.open({ kind: 'write', id: target && target.id })}>
            <p><NavLink href={viewHref(NOT_SUBMITTED)} onNavigate={() => navigation.open(NOT_SUBMITTED)}>{t.notSubmittedYet}</NavLink></p>
          </DraftsPage>
        );
      case 'login':
        return (
          <SignInPage t={t} productName={t.productName} rememberMe={publicSettings.rememberMe.enabled}
            otherAccounts={publicSettings.iam.signIn ? [agtSignIn(t, iamUrl)] : []}
            onSignedIn={(signedIn) => {
              setMember(signedIn);
              navigation.open(afterSignIn.current);
              afterSignIn.current = HOME;
              notices.show('success', formatTranslation(t.signedInAs, { name: signedIn.displayName }));
            }} />
        );
      default:
    }
    // The member's images.
    if (!member) return memberGate(t.signInForImages);
    return <MyImagesPage t={t} locale={locale} offsetMinutes={offsetMinutes} useLabel={() => t.imageUse} />;
  }

  // The feed of the archive, as a spreadsheet reads it, and who is behind it.
  const footer: FooterEntry[] = [{ label: t.publishedCsv, href: '/api/published-logs.csv', type: 'text/csv' }];
  if (publicSettings.publicUrl) footer.push({ label: t.atomFeed, href: '/api/published-logs.atom', type: 'application/atom+xml' });
  const htfUrl = safeHttpUrl(publicSettings.htfUrl);
  const maintainerUrl = safeHttpUrl(publicSettings.maintainerUrl);
  if (htfUrl) footer.push({ label: t.htfWebsite, href: htfUrl });
  if (publicSettings.maintainerName && maintainerUrl) {
    footer.push({ label: formatTranslation(t.maintainedBy, { name: publicSettings.maintainerName }), href: maintainerUrl });
  }

  const sentBack = counts?.changesRequested ?? 0;
  const openFromAccount = (next: View) => { setShowAccount(false); navigation.open(next); };
  return (
    <SiteFrame t={t} productName={t.productName} brand={BRAND} onHome={openHome} account={account} view={viewHref(view)}
      supportUrl={safeHttpUrl(publicSettings.supportUrl)} footerEntries={footer}
      buttons={(
        <>
          {member && (
            <HeaderButton icon={<PenIcon />} label={t.newLog} href={viewHref({ kind: 'write', id: null })}
              onNavigate={() => navigation.open({ kind: 'write', id: null })} current={view.kind === 'write'} />
          )}
          {member && (drafts.count > 0 || view.kind === 'drafts') && (
            <HeaderButton icon={<DocumentIcon />} label={t.myDrafts} count={drafts.count} href={viewHref({ kind: 'drafts' })}
              onNavigate={() => navigation.open({ kind: 'drafts' })} current={view.kind === 'drafts'} />
          )}
          {sentBack > 0 && (
            <HeaderButton icon={<UndoIcon />} label={formatTranslation(t.countedLink, { label: t.changesRequestedLink, count: sentBack })} count={sentBack}
              href={viewHref(SENT_BACK)} onNavigate={() => navigation.open(SENT_BACK)} current={viewHref(view) === viewHref(SENT_BACK)} />
          )}
          <HeaderButton icon={<CalendarIcon />} label={t.timeline} href={viewHref({ kind: 'timeline' })}
            onNavigate={() => navigation.open({ kind: 'timeline' })} current={view.kind === 'timeline'} />
          <HeaderButton icon={<ChartIcon />} label={t.statistics} dialog={{ id: 'stats-dialog', open: statsOpen }} onClick={() => setShowStats(true)} />
          {historyAppUrl && <HeaderButton icon={<HistoryIcon />} label={t.historyApp} href={historyAppUrl} />}
        </>
      )}
      settings={{ dialog: { id: 'settings-dialog', open: showSettings }, onOpen: () => setShowSettings(true) }}
      dialogs={(
        <>
          <MemberAccount t={t} id="account-dialog" member={member} open={showAccount} onClose={() => setShowAccount(false)} onMember={setMember}
            roleName={({ role }) => t[`role.${role}`]} securityLevels={false} otherAccounts={agtAccounts(t, iamUrl)}>
            <NavLink href={viewHref(MY_LOGS)} onNavigate={() => openFromAccount(MY_LOGS)}>{t.myLogs}</NavLink>
            {publicSettings.uploads.membersManage && (
              <NavLink href={viewHref({ kind: 'images' })} onNavigate={() => openFromAccount({ kind: 'images' })}>{t.myImages}</NavLink>
            )}
          </MemberAccount>
          {statsOpen && <StatsDialog t={t} locale={locale} onFilters={openLogs} onClose={closeStats} />}
          {showSettings && (
            <SettingsDialog t={t} productName={t.productName} store={settingsStore} settings={settings} onChange={setSettings} onClose={() => setShowSettings(false)} />
          )}
        </>
      )}>
      {page()}
    </SiteFrame>
  );
}

export default App;
