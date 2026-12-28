import { useEffect, useState } from 'react';
import { agtAccounts, agtSignIn } from '@agt/agt-sign-in/ui/agtAccount';
import { resolveTimeZone } from '@agt/core/lib/displaySettings';
import { defaultPublicSettings } from '@agt/core/lib/publicSettings';
import { formatTranslation } from '@agt/core/lib/translations';
import { safeHttpUrl } from '@agt/core/lib/urls';
import { HeaderButton } from '@agt/core/ui/HeaderButton';
import { PenIcon } from '@agt/core/ui/Icons';
import { MemberAccount } from '@agt/core/ui/MemberAccount';
import { MyImagesPage } from '@agt/core/ui/MyImagesPage';
import { NavLink } from '@agt/core/ui/NavLink';
import { SettingsDialog } from '@agt/core/ui/SettingsDialog';
import { SignInPage } from '@agt/core/ui/SignInPage';
import { SiteFrame } from '@agt/core/ui/SiteFrame';
import type { HeaderAccount } from '@agt/core/ui/SiteHeader';
import { useDisplaySettings } from '@agt/core/ui/useDisplaySettings';
import { useMemberSession } from '@agt/core/ui/useMemberSession';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { usePublicSettings } from '@agt/core/ui/usePublicSettings';
import { useView } from '@agt/core/ui/useView';
import { NoteList } from './components/NoteList';
import { NotePage } from './components/NotePage';
import { WritePage } from './components/WritePage';
import { roleAtLeast } from './lib/api';
import type { PublicSettings } from './lib/api';
import { viewFromSearch, viewHref } from './lib/pages';
import type { View } from './lib/pages';
import { settingsStore } from './lib/settings';
import { getTranslations } from './translations';

const DEFAULT_PUBLIC_SETTINGS: PublicSettings = { ...defaultPublicSettings('AGT Template'), iam: { signIn: false } };

/** The public site: the core's frame around the page that the address names. */
function App() {
  const [settings, setSettings] = useDisplaySettings(settingsStore);
  const publicSettings = usePublicSettings(DEFAULT_PUBLIC_SETTINGS);
  /** Undefined until the server has said who is signed in, null for a visitor. */
  const [member, setMember] = useMemberSession();
  const { view, visit, navigation } = useView<View>({ fromSearch: viewFromSearch, toHref: viewHref });
  const [showSettings, setShowSettings] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const notices = usePageNotices();
  const t = getTranslations(settings.locale);
  const { locale } = settings;
  const { offsetMinutes } = resolveTimeZone(settings.timeZone);
  const iamUrl = safeHttpUrl(publicSettings.iam.url ?? '');
  const editor = member != null && roleAtLeast(member.role, 'Editor');

  useEffect(() => { document.title = publicSettings.siteTitle || t.productName; }, [publicSettings.siteTitle, t.productName]);

  // Signed in already, such as after Back: there is nothing to do on the sign-in page.
  useEffect(() => {
    if (member && view.kind === 'login') navigation.replace({ kind: 'home' });
  }, [member, view, navigation]);

  const openHome = () => navigation.open({ kind: 'home' });
  const openSignIn = () => navigation.open({ kind: 'login' });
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
        return <NoteList t={t} locale={locale} offsetMinutes={offsetMinutes} onOpen={(id) => navigation.open({ kind: 'note', id })} />;
      case 'note':
        return (
          <NotePage key={view.id} t={t} locale={locale} offsetMinutes={offsetMinutes} id={view.id} editor={editor} {...toolbar} onHome={openHome}
            onEdit={() => navigation.open({ kind: 'write', id: view.id })}
            onDeleted={() => { openHome(); notices.show('success', t.noteDeleted); }} />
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
    // Writing, and the member's images.
    if (member === undefined) return <p className="loading-note" role="status">{t.loading}</p>;
    if (!editor) {
      return (
        <section className="state-panel" aria-labelledby="editors-only">
          <h1 id="editors-only">{t.membersOnly}</h1>
          <p>{member ? t.roleCannotWrite : t.signInToWrite}</p>
          {!member && <p><NavLink className="back-link" href={viewHref({ kind: 'login' })} onNavigate={openSignIn}>{t.signIn}</NavLink></p>}
        </section>
      );
    }
    if (view.kind === 'images') return <MyImagesPage t={t} locale={locale} offsetMinutes={offsetMinutes} useLabel={() => t.imageUse} />;
    return (
      <WritePage key={visit} t={t} locale={locale} id={view.id} maxImageBytes={publicSettings.uploads.maxImageBytes} {...toolbar} onHome={openHome}
        // The page stays, now with the note's address, unless the member has left it meanwhile.
        onCreated={(id) => { if (navigation.isCurrent(visit)) navigation.replace({ kind: 'write', id }); }}
        onClose={(note) => navigation.open(note ? { kind: 'note', id: note.id } : { kind: 'home' })} />
    );
  }

  return (
    <SiteFrame t={t} productName={t.productName} onHome={openHome} account={account} view={viewHref(view)}
      supportUrl={safeHttpUrl(publicSettings.supportUrl)}
      settings={{ dialog: { id: 'settings-dialog', open: showSettings }, onOpen: () => setShowSettings(true) }}
      buttons={editor && (
        <HeaderButton icon={<PenIcon />} label={t.newNote} href={viewHref({ kind: 'write', id: null })}
          onNavigate={() => navigation.open({ kind: 'write', id: null })} current={view.kind === 'write' && view.id === null} />
      )}
      dialogs={(
        <>
          <MemberAccount t={t} id="account-dialog" member={member} open={showAccount} onClose={() => setShowAccount(false)} onMember={setMember}
            roleName={({ role }) => t[`role.${role}`]} securityLevels={false} otherAccounts={agtAccounts(t, iamUrl)}>
            {editor && publicSettings.uploads.membersManage && (
              <NavLink href={viewHref({ kind: 'images' })} onNavigate={() => { setShowAccount(false); navigation.open({ kind: 'images' }); }}>{t.myImages}</NavLink>
            )}
          </MemberAccount>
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
