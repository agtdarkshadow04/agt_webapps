import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import type { CoreAdminTranslations } from '../../lib/adminTranslations';
import { ApiError, apiRequest } from '../../lib/client';
import { applyDisplaySettings, resolveTimeZone } from '../../lib/displaySettings';
import type { DisplaySettings } from '../../lib/displaySettings';
import { leavePage } from '../../lib/leaving';
import { clearNotices, showNotice } from '../../lib/notices';
import { formatTranslation } from '../../lib/translations';
import type { CoreTranslations } from '../../lib/translations';
import { HeaderButton } from '../HeaderButton';
import { AlertIcon, ExternalLinkIcon, SettingsIcon, SignOutIcon } from '../Icons';
import { MaintenanceNotice } from '../MaintenanceNotice';
import { SettingsDialog } from '../SettingsDialog';
import { HeaderFrame } from '../SiteHeader';
import { TitleBar } from '../TitleBar';
import { AccountPanel } from './AccountPanel';
import { AuditLogPanel } from './AuditLogPanel';
import { BackupPanel } from './BackupPanel';
import { ImagesPanel } from './ImagesPanel';
import { MembersPanel } from './MembersPanel';
import { ServerLogPanel } from './ServerLogPanel';
import { SettingsPanel } from './SettingsPanel';
import { LoginScreen, SetupScreen } from './SignInScreens';
import { AdminContext, errorMessage } from './context';
import type { AdminContextValue, AdminDefinition } from './context';

type Phase =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'setup'; setupPasswordConfigured: boolean }
  | { kind: 'login' }
  | { kind: 'dashboard'; username: string; setupPasswordStillSet: boolean; version: string };

interface Tab {
  id: string;
  label: string;
  panel: ReactNode;
}

const openSite = () => window.location.assign('/');

/**
 * The whole Admin dashboard of an AGT app: first-run setup, sign-in, the header, and the tabs, the app's own first and
 * then Images and Members (in an app that has them), Settings, Server log, Audit log, Backup & restore and Account.
 */
export function AdminApp<T extends CoreAdminTranslations, P extends CoreTranslations, S extends DisplaySettings>(
  { definition }: { definition: AdminDefinition<T, P, S> },
) {
  const [settings, setSettings] = useState(definition.settingsStore.load);
  const [showSettings, setShowSettings] = useState(false);
  const { locale } = settings;
  const zone = useMemo(() => resolveTimeZone(settings.timeZone), [settings.timeZone]);
  const t = definition.strings(locale);
  const pt = definition.publicStrings(locale);
  const productName = definition.productName(pt);
  const context = useMemo<AdminContextValue>(() => ({
    t, pt, locale, timeZone: zone.label, timeZoneOffset: zone.offsetMinutes, definition: definition as unknown as AdminDefinition,
  }), [t, pt, locale, zone, definition]);
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [shown, setShown] = useState(definition.tabs[0]?.id ?? (definition.images ? 'images' : definition.members ? 'members' : 'settings'));
  const [logSummary, setLogSummary] = useState({ unseenWarnings: 0, unseenErrors: 0 });
  const [loginNotice, setLoginNotice] = useState('');
  const tabList = useRef<HTMLDivElement>(null);
  const strings = useRef(context);
  strings.current = context;

  const refresh = useCallback(async () => {
    try {
      // While a restore is failed, only the recovery session's session check gets through (BAK-11), so a
      // maintenance answer here means the admin exists.
      const status = await apiRequest<{ adminExists: boolean; setupPasswordConfigured: boolean }>('/api/setup/status')
        .catch((error: unknown) => {
          if (error instanceof ApiError && error.code === 'maintenance') return { adminExists: true, setupPasswordConfigured: false };
          throw error;
        });
      if (!status.adminExists) {
        setPhase({ kind: 'setup', setupPasswordConfigured: status.setupPasswordConfigured });
        return;
      }
      try {
        const session = await apiRequest<{ username: string; setupPasswordStillSet: boolean; version: string }>('/api/admin/session');
        setPhase({ kind: 'dashboard', ...session });
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) setPhase({ kind: 'login' });
        else throw error;
      }
    } catch (error) {
      setPhase({ kind: 'error', message: errorMessage(error, strings.current) });
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    applyDisplaySettings(settings);
    document.title = `${t.title} · ${productName}`;
  }, [settings, t.title, productName]);

  const changeSettings = (next: S) => {
    setSettings(next);
    try {
      definition.settingsStore.save(next);
    } catch (error: unknown) {
      console.error('Unable to save the display settings', error);
    }
  };

  // Unseen server log warnings and errors: fetched when the dashboard loads and when tabs change, never polled in the
  // background (LOG-21). Opening the Server log tab marks them as seen.
  const refreshLogSummary = useCallback(async (markSeen: boolean) => {
    try {
      setLogSummary(await apiRequest<{ unseenWarnings: number; unseenErrors: number }>(
        markSeen ? '/api/admin/logs/server/seen' : '/api/admin/logs/server/summary',
        { method: markSeen ? 'POST' : 'GET' },
      ));
    } catch {
      // The badge is optional; the Server log tab shows its own errors.
    }
  }, []);

  useEffect(() => {
    if (phase.kind === 'dashboard') void refreshLogSummary(shown === 'serverLog');
  }, [phase.kind, refreshLogSummary, shown]);

  const endSession = (notice = '') => {
    clearNotices();
    setLoginNotice(notice);
    setPhase({ kind: 'login' });
  };

  const signOut = async () => {
    try {
      await apiRequest('/api/admin/logout', { method: 'POST' });
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) {
        showNotice('sign-out', 'error', errorMessage(error, context));
        return;
      }
    }
    endSession();
  };

  const tabs: Tab[] = [
    ...definition.tabs.map(({ id, label, Panel }) => ({ id, label: label(t), panel: <Panel /> })),
    ...(definition.images ? [{ id: 'images', label: t.tabImages, panel: <ImagesPanel /> }] : []),
    ...(definition.members ? [{ id: 'members', label: t.tabMembers, panel: <MembersPanel /> }] : []),
    { id: 'settings', label: t.tabSettings, panel: <SettingsPanel /> },
    { id: 'serverLog', label: t.tabServerLog, panel: <ServerLogPanel onCleared={() => void refreshLogSummary(true)} /> },
    { id: 'auditLog', label: t.tabAuditLog, panel: <AuditLogPanel /> },
    { id: 'backup', label: t.tabBackup, panel: <BackupPanel onSessionEnded={endSession} /> },
    { id: 'account', label: t.tabAccount, panel: phase.kind === 'dashboard' && (
      <AccountPanel username={phase.username} onUsername={(username) => setPhase({ ...phase, username })} />
    ) },
  ];
  const current = tabs.find((tab) => tab.id === shown) ?? tabs[0];
  const unseen = logSummary.unseenWarnings + logSummary.unseenErrors;

  /** The arrow keys, Home and End move between the tabs, which are one stop for Tab. */
  const moveTab = (event: KeyboardEvent) => {
    const index = tabs.indexOf(current);
    const to = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const next = (to + tabs.length) % tabs.length;
    leavePage(() => {
      setShown(tabs[next].id);
      tabList.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
    });
  };

  return (
    <AdminContext.Provider value={context}>
      <div className="app-shell">
        <a className="skip-link" href="#main-content">{pt.skipToContent}</a>
        <HeaderFrame t={pt} productName={productName} brand={definition.brand} onHome={openSite}>
          {phase.kind === 'dashboard' && unseen > 0 && shown !== 'serverLog' && (
            <HeaderButton icon={<AlertIcon />} label={formatTranslation(t.unseenServerLog, { count: unseen })} count={unseen}
              onClick={() => setShown('serverLog')} />
          )}
          <HeaderButton icon={<ExternalLinkIcon />} label={t.viewSite} href="/" onNavigate={openSite} />
          {phase.kind === 'dashboard' && <HeaderButton icon={<SignOutIcon />} label={t.signOut} onClick={() => leavePage(() => void signOut())} />}
          <HeaderButton className="settings-button" icon={<SettingsIcon />} label={pt.displayPreferences}
            dialog={{ id: 'settings-dialog', open: showSettings }} onClick={() => setShowSettings(true)} />
        </HeaderFrame>
        <MaintenanceNotice text={pt.maintenanceNotice} />
        <main id="main-content" className="main-content">
          {phase.kind === 'loading' && <p className="loading-note" role="status">{t.loading}</p>}
          {phase.kind === 'error' && <p className="error-note" role="alert">{formatTranslation(t.requestFailed, { message: phase.message })}</p>}
          {phase.kind === 'setup' && <SetupScreen configured={phase.setupPasswordConfigured} onDone={() => void refresh()} />}
          {phase.kind === 'login' && <LoginScreen notice={loginNotice} onDone={() => { setLoginNotice(''); void refresh(); }} />}
          {phase.kind === 'dashboard' && (
            <>
              <TitleBar id="admin-title" title={t.title} facts={[
                { label: t.username, value: phase.username }, { label: t.version, value: phase.version },
              ]} />
              {phase.setupPasswordStillSet && (
                <p className="admin-notice" role="status">
                  {formatTranslation(t.setupPasswordStillSet, { variable: definition.setupPasswordVariable })}
                </p>
              )}
              <div className="admin-tabs" role="tablist" aria-label={t.title} ref={tabList} onKeyDown={moveTab}>
                {tabs.map((tab) => (
                  <button key={tab.id} id={`tab-${tab.id}`} className="admin-tab" type="button" role="tab" tabIndex={tab === current ? 0 : -1}
                    aria-selected={tab === current} aria-controls="admin-tab-panel" onClick={() => leavePage(() => setShown(tab.id))}>
                    {tab.label}
                    {tab.id === 'serverLog' && unseen > 0 && (
                      <span className={logSummary.unseenErrors > 0 ? 'admin-badge danger' : 'admin-badge'}>{unseen}</span>
                    )}
                  </button>
                ))}
              </div>
              <div id="admin-tab-panel" role="tabpanel" aria-labelledby={`tab-${current.id}`} key={current.id}>{current.panel}</div>
            </>
          )}
        </main>
        {showSettings && (
          <SettingsDialog t={pt} productName={productName} store={definition.settingsStore} settings={settings}
            onChange={changeSettings} onClose={() => setShowSettings(false)} />
        )}
      </div>
    </AdminContext.Provider>
  );
}
