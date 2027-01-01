import { useEffect, useState } from 'react';
import { agtAccounts, agtSignIn } from '@agt/agt-sign-in/ui/agtAccount';
import { resolveTimeZone } from '@agt/core/lib/displaySettings';
import type { DraftItem } from '@agt/core/lib/drafts';
import { defaultPublicSettings } from '@agt/core/lib/publicSettings';
import { formatTranslation } from '@agt/core/lib/translations';
import { safeHttpUrl } from '@agt/core/lib/urls';
import { DraftsPage } from '@agt/core/ui/DraftsPage';
import { HeaderButton } from '@agt/core/ui/HeaderButton';
import { DocumentIcon, PenIcon, TagIcon, ThumbsUpIcon } from '@agt/core/ui/Icons';
import { MemberAccount } from '@agt/core/ui/MemberAccount';
import { MyImagesPage } from '@agt/core/ui/MyImagesPage';
import { NavLink } from '@agt/core/ui/NavLink';
import { SettingsDialog, SettingsField } from '@agt/core/ui/SettingsDialog';
import { SignInPage } from '@agt/core/ui/SignInPage';
import { SiteFrame } from '@agt/core/ui/SiteFrame';
import type { HeaderAccount } from '@agt/core/ui/SiteHeader';
import { useDraftCount } from '@agt/core/ui/useDraftCount';
import { useDisplaySettings } from '@agt/core/ui/useDisplaySettings';
import { useMemberSession } from '@agt/core/ui/useMemberSession';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { usePublicSettings } from '@agt/core/ui/usePublicSettings';
import { useView } from '@agt/core/ui/useView';
import { ArticleList } from './components/ArticleList';
import { ArticlePage } from './components/ArticlePage';
import { FeedbackPage } from './components/FeedbackPage';
import { HistoryPage } from './components/HistoryPage';
import { TagsDialog } from './components/TagsDialog';
import { WritePage } from './components/WritePage';
import { useTags } from './components/useTags';
import type { PublicSettings } from './lib/api';
import { EVERY_ARTICLE } from './lib/articleList';
import { isModerator } from './lib/articles';
import { viewFromSearch, viewHref } from './lib/pages';
import type { View } from './lib/pages';
import { settingsStore } from './lib/settings';
import { getTranslations } from './translations';

const DEFAULT_PUBLIC_SETTINGS: PublicSettings = {
  ...defaultPublicSettings('AGT Knowledge Base'), iam: { signIn: false },
  siteSubtitle: '', publicBrowsing: true, newArticleLevel: 1,
};

const HOME: View = { kind: 'home', list: EVERY_ARTICLE };

/** The public site: the core's frame around the page that the address names. */
function App() {
  const [settings, setSettings] = useDisplaySettings(settingsStore);
  const publicSettings = usePublicSettings(DEFAULT_PUBLIC_SETTINGS);
  /** Undefined until the server has said who is signed in, null for a visitor. */
  const [member, setMember] = useMemberSession();
  const { view, visit, navigation } = useView<View>({ fromSearch: viewFromSearch, toHref: viewHref });
  const [showSettings, setShowSettings] = useState(false);
  const [showTags, setShowTags] = useState(false);
  /** Counts the changes to tags: an article shows them, so it is loaded again. */
  const [revision, setRevision] = useState(0);
  const { tags, reloadTags } = useTags(member);
  const drafts = useDraftCount(member?.id ?? null, visit);
  const [showAccount, setShowAccount] = useState(false);
  const notices = usePageNotices();
  const t = getTranslations(settings.locale);
  const { locale } = settings;
  const { offsetMinutes } = resolveTimeZone(settings.timeZone);
  const iamUrl = safeHttpUrl(publicSettings.iam.url ?? '');

  useEffect(() => { document.title = publicSettings.siteTitle || t.productName; }, [publicSettings.siteTitle, t.productName]);

  // Signed in already, such as after Back: there is nothing to do on the sign-in page.
  useEffect(() => {
    if (member && view.kind === 'login') navigation.replace(HOME);
  }, [member, view, navigation]);

  const openHome = () => navigation.open(HOME);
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
        return (
          // Signing in or out shows other articles.
          <ArticleList key={member?.id ?? ''} t={t} locale={locale} offsetMinutes={offsetMinutes} {...toolbar} query={view.list}
            tags={tags} revision={revision} maxLevel={member?.securityLevel ?? 0} rows={settings.rows === true}
            title={publicSettings.siteTitle} subtitle={publicSettings.siteSubtitle} onQuery={(list) => navigation.open({ kind: 'home', list })}
            onOpen={(id) => navigation.open({ kind: 'article', id })} onSignIn={openSignIn} />
        );
      case 'article':
        return (
          <ArticlePage key={`${view.id} ${member?.id}`} t={t} locale={locale} offsetMinutes={offsetMinutes} id={view.id} revision={revision} member={member ?? null} {...toolbar}
            publicUrl={publicSettings.publicUrl} publicBrowsing={publicSettings.publicBrowsing} downloads={settings.downloads === true} onHome={openHome}
            onEdit={() => navigation.open({ kind: 'write', id: view.id })}
            onHistory={() => navigation.open({ kind: 'history', id: view.id })}
            onDeleted={() => { openHome(); notices.show('success', t.articleDeleted); }} />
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
    // Writing, an article's history, what members answered, and the member's images.
    if (member === undefined) return <p className="loading-note" role="status">{t.loading}</p>;
    if (!member) {
      return (
        <section className="state-panel" aria-labelledby="editors-only">
          <h1 id="editors-only">{t.membersOnly}</h1>
          <p>{view.kind === 'history' ? t.signInForHistory : view.kind === 'feedback' ? t.signInForFeedback : t.signInToWrite}</p>
          <p><NavLink className="back-link" href={viewHref({ kind: 'login' })} onNavigate={openSignIn}>{t.signIn}</NavLink></p>
        </section>
      );
    }
    if (view.kind === 'images') return <MyImagesPage t={t} locale={locale} offsetMinutes={offsetMinutes} useLabel={(use) => (use.status === 'earlier' ? t.earlierVersion : t.article)} />;
    if (view.kind === 'drafts') {
      const draftView = ({ id, target }: DraftItem): View => (target ? { kind: 'write', id: target.id } : { kind: 'write', id: null, draft: id });
      return <DraftsPage t={t} locale={locale} offsetMinutes={offsetMinutes} href={(draft) => viewHref(draftView(draft))} onOpen={(draft) => navigation.open(draftView(draft))} onChanged={drafts.recount} />;
    }
    if (view.kind === 'feedback') return <FeedbackPage t={t} locale={locale} onOpen={(id) => navigation.open({ kind: 'article', id })} />;
    if (view.kind === 'history') {
      const openArticle = () => navigation.open({ kind: 'article', id: view.id });
      return (
        <HistoryPage key={visit} t={t} locale={locale} offsetMinutes={offsetMinutes} id={view.id} member={member} {...toolbar} onHome={openHome} onArticle={openArticle}
          onRestored={(version) => { openArticle(); notices.show('success', formatTranslation(t.versionRestored, { version })); }} />
      );
    }
    return (
      <WritePage key={visit} t={t} locale={locale} member={member} newLevel={publicSettings.newArticleLevel} tags={tags} onTagsChanged={reloadTags} id={view.id} draftId={view.draft ?? null} maxImageBytes={publicSettings.uploads.maxImageBytes} {...toolbar} onHome={openHome} onDrafts={drafts.recount}
        onNewDraft={(draft) => { if (navigation.isCurrent(visit)) navigation.replace({ kind: 'write', id: null, ...(draft && { draft }) }); }}
        // The page stays, now with the article's address, unless the member has left it meanwhile.
        onCreated={(id) => { if (navigation.isCurrent(visit)) navigation.replace({ kind: 'write', id }); }}
        onClose={(article) => navigation.open(article ? { kind: 'article', id: article.id } : HOME)} />
    );
  }

  return (
    <SiteFrame t={t} productName={t.productName} onHome={openHome} account={account} view={viewHref(view)}
      supportUrl={safeHttpUrl(publicSettings.supportUrl)}
      settings={{ dialog: { id: 'settings-dialog', open: showSettings }, onOpen: () => setShowSettings(true) }}
      buttons={member && (
        <>
          <HeaderButton icon={<PenIcon />} label={t.newArticle} href={viewHref({ kind: 'write', id: null })}
            onNavigate={() => navigation.open({ kind: 'write', id: null })} current={view.kind === 'write' && view.id === null && !view.draft} />
          {(drafts.count > 0 || view.kind === 'drafts') && (
            <HeaderButton icon={<DocumentIcon />} label={t.myDrafts} count={drafts.count} href={viewHref({ kind: 'drafts' })}
              onNavigate={() => navigation.open({ kind: 'drafts' })} current={view.kind === 'drafts'} />
          )}
          {isModerator(member) && (
            <>
              <HeaderButton icon={<TagIcon />} label={t.manageTags} dialog={{ id: 'tags-dialog', open: showTags }} onClick={() => setShowTags(true)} />
              <HeaderButton icon={<ThumbsUpIcon />} label={t.feedback} href={viewHref({ kind: 'feedback' })}
                onNavigate={() => navigation.open({ kind: 'feedback' })} current={view.kind === 'feedback'} />
            </>
          )}
        </>
      )}
      dialogs={(
        <>
          <MemberAccount t={t} id="account-dialog" member={member} open={showAccount} onClose={() => setShowAccount(false)} onMember={setMember}
            roleName={({ role }) => t[`role.${role}`]} securityLevels otherAccounts={agtAccounts(t, iamUrl)}>
            {publicSettings.uploads.membersManage && (
              <NavLink href={viewHref({ kind: 'images' })} onNavigate={() => { setShowAccount(false); navigation.open({ kind: 'images' }); }}>{t.myImages}</NavLink>
            )}
          </MemberAccount>
          {showTags && member && isModerator(member) && (
            <TagsDialog t={t} tags={tags ?? []} onClose={() => setShowTags(false)}
              onChanged={() => reloadTags().finally(() => setRevision((now) => now + 1))} />
          )}
          {showSettings && (
            <SettingsDialog t={t} productName={t.productName} store={settingsStore} settings={settings} onChange={setSettings} onClose={() => setShowSettings(false)}>
              <SettingsField label={t.listLayout} help={t.listLayoutHelp}>
                <select value={settings.rows ? 'rows' : 'cards'} onChange={(event) => {
                  const { rows: _was, ...rest } = settings;
                  setSettings(event.target.value === 'rows' ? { ...rest, rows: true } : rest);
                }}>
                  <option value="cards">{t.cards}</option>
                  <option value="rows">{t.rows}</option>
                </select>
              </SettingsField>
              {member && (
                <SettingsField label={t.downloads} help={t.downloadsHelp}>
                  <select value={settings.downloads ? 'on' : 'off'} onChange={(event) => {
                    const { downloads: _was, ...rest } = settings;
                    setSettings(event.target.value === 'on' ? { ...rest, downloads: true } : rest);
                  }}>
                    <option value="off">{t.downloadsOff}</option>
                    <option value="on">{t.downloadsOn}</option>
                  </select>
                </SettingsField>
              )}
            </SettingsDialog>
          )}
        </>
      )}>
      {page()}
    </SiteFrame>
  );
}

export default App;
