import { useCallback, useEffect, useRef, useState } from 'react';
import { applyDisplaySettings, resolveTimeZone } from '@agt/core/lib/displaySettings';
import { ConfirmDialog, Dialog } from '@agt/core/ui/Dialog';
import { HeaderButton } from '@agt/core/ui/HeaderButton';
import { ChartIcon, PenIcon, TagIcon, UndoIcon, UploadIcon } from '@agt/core/ui/Icons';
import { NavLink } from '@agt/core/ui/NavLink';
import type { FooterEntry } from '@agt/core/ui/SiteFooter';
import { SettingsDialog } from '@agt/core/ui/SettingsDialog';
import { SiteFrame } from '@agt/core/ui/SiteFrame';
import type { HeaderAccount } from '@agt/core/ui/SiteHeader';
import type { MemberSession, PublicSettings } from './lib/api';
import { ApiError, apiRequest } from '@agt/core/lib/client';
import { errorText } from '@agt/core/lib/errors';
import { getMemberSession, memberSignOut } from './lib/memberApi';
import type { ArticleCounts } from './lib/articles';
import { getArticleCounts } from './lib/writingApi';
import { dialogOfView, pageHref, viewFromSearch, viewHref, writeHref } from './lib/pages';
import { emptyFilters, hasListFilters, statusesFor } from './lib/articleList';
import type { ListFilters } from './lib/articleList';
import type { HeaderDialog, PageName, View } from './lib/pages';
import { roleAtLeast } from './lib/api';
import { settingsStore } from './lib/settings';
import { safeHttpUrl } from '@agt/core/lib/urls';
import { formatTranslation, getTranslations } from './translations';
import { AccountDialog } from './components/AccountDialog';
import { ArticlePage } from './components/ArticlePage';
import { AuthorPage } from './components/AuthorPage';
import { ArticlesPane } from './components/ArticlesPane';
import { MyImagesPage } from './components/MyImagesPage';
import { CategoriesPanel } from './components/CategoriesPanel';
import { ImportDialog } from './components/ImportDialog';
import { SignInPage } from './components/SignInPage';
import { EmbedDialog } from './components/EmbedDialog';
import { StatsDialog } from './components/StatsDialog';
import { WritePage, canWrite } from './components/WritePage';
import { MAX_IMAGE_BYTES } from '@agt/core/lib/uploads';
import { clearNotices } from '@agt/core/lib/notices';
import { usePageNotices } from '@agt/core/ui/usePageNotices';

/** Used until `GET /api/settings/public` answers, and if it fails: the defaults of `EDITABLE_SETTINGS`. */
const DEFAULT_PUBLIC_SETTINGS: PublicSettings = {
  siteTitle: 'AGT Dispatch',
  supportUrl: 'https://www.nms-agt.com/support',
  publicUrl: null,
  iam: { signIn: false },
  rememberMe: { enabled: false, days: 30 },
  uploads: { membersManage: true, maxImageBytes: MAX_IMAGE_BYTES },
  embedOrigins: [],
};

/** Links from the settings are shown only as absolute http(s) URLs (SEC-13). */
const linkOrNull = (value: string) => safeHttpUrl(value);

/** The address of the view shown, without the fragment. */
const currentAddress = () => window.location.pathname + window.location.search;

function App() {
  const [settings, setSettings] = useState(settingsStore.load);
  const [publicSettings, setPublicSettings] = useState<PublicSettings>(DEFAULT_PUBLIC_SETTINGS);
  const [showSettings, setShowSettings] = useState(false);
  const [view, setView] = useState<View>(() => viewFromSearch(window.location.search));
  /** The signed-in member; undefined until `GET /api/member/session` answers (MEM-8). */
  const [member, setMember] = useState<MemberSession | null | undefined>(undefined);
  const [showAccount, setShowAccount] = useState(false);
  const [showEmbed, setShowEmbed] = useState(false);
  /** The Categories or Statistics dialog opened from the header (#55); a former page's link opens one through `view`. */
  const [headerDialog, setHeaderDialog] = useState<HeaderDialog | null>(null);
  const [confirmSignOutEverywhere, setConfirmSignOutEverywhere] = useState(false);
  const notices = usePageNotices();
  /** The writing pages' counts (#8), for writers; refreshed after every change they make. */
  const [counts, setCounts] = useState<ArticleCounts | null>(null);
  /** Where the sign-in prompt of a members' address sends the member back once signed in. */
  const returnAfterSignIn = useRef<View | null>(null);
  /** The header's Import dialog (#55, plan §15.1). */
  const [showImport, setShowImport] = useState(false);
  /** A new key after an import, so the article list loads again. */
  const [reloadKey, setReloadKey] = useState(0);
  /**
   * A new key for every navigation, so a write page is never reused: a new article never gets the last one's form,
   * and a write page's late first save (`onCreated`) acts only while that page is still the one shown.
   */
  const [writeKey, setWriteKey] = useState(0);
  const writeKeyRef = useRef(0);
  const nextWriteKey = useCallback(() => { writeKeyRef.current += 1; setWriteKey(writeKeyRef.current); }, []);
  const returnedHome = useRef(false);
  const translations = getTranslations(settings.locale);

  const shownAddress = useRef(currentAddress());
  const setAddress = useCallback((change: 'pushState' | 'replaceState', href: string) => {
    window.history[change](null, '', href);
    shownAddress.current = currentAddress();
  }, []);

  // No router (STACK-2): the query string names the view (FE-4); history navigation follows the URL.
  useEffect(() => {
    const follow = () => {
      // A link within the page, such as a heading or a footnote, only changes the fragment: the page stays as it is.
      const same = shownAddress.current === currentAddress();
      shownAddress.current = currentAddress();
      if (same) return;
      clearNotices();
      nextWriteKey();
      setHeaderDialog(null);
      setView(viewFromSearch(window.location.search));
    };
    window.addEventListener('popstate', follow);
    return () => window.removeEventListener('popstate', follow);
  }, [nextWriteKey]);

  const navigate = useCallback((next: View) => {
    // A message belongs to the page it was made for; one for the next page is shown after navigating.
    clearNotices();
    returnAfterSignIn.current = null;
    setAddress('pushState', viewHref(next));
    nextWriteKey();
    setHeaderDialog(null);
    setView(next);
    window.scrollTo(0, 0);
  }, [nextWriteKey]);

  /** Keeps the action bar of the article list and of an article below the header. */
  const pinToolbar = (pinned: boolean) => setSettings((now) => {
    const { pinToolbar: _was, ...rest } = now;
    return pinned ? { ...rest, pinToolbar: true } : rest;
  });

  const openSignIn = useCallback(() => navigate({ kind: 'page', page: 'login' }), [navigate]);
  const openArticle = useCallback((id: string) => navigate({ kind: 'article', id }), [navigate]);
  const openPage = useCallback((page: PageName) => navigate({ kind: 'page', page }), [navigate]);
  const openWrite = useCallback((id: string | null) => navigate({ kind: 'write', id }), [navigate]);
  const openAuthor = useCallback((id: string) => navigate({ kind: 'author', id }), [navigate]);
  /** The article list's filters (plan §15.3): no filter is the front page `/`. */
  const openSearch = useCallback((filters: ListFilters) => {
    navigate(hasListFilters(filters) ? { kind: 'search', filters } : { kind: 'home' });
  }, [navigate]);

  const refreshCounts = useCallback(() => {
    if (!canWrite(member)) { setCounts(null); return; }
    getArticleCounts().then(setCounts).catch((error: unknown) => console.error('Unable to load the article counts', error));
  }, [member]);
  useEffect(() => { refreshCounts(); }, [refreshCounts]);

  // A signed-in member who reaches `?page=login` (Back, a bookmark) gets the front page, not a second sign-in.
  useEffect(() => {
    if (member && view.kind === 'page' && view.page === 'login') {
      setAddress('replaceState', '/');
      setView({ kind: 'home' });
    }
  }, [member, view]);

  const showHome = useCallback(() => {
    navigate({ kind: 'home' });
    returnedHome.current = true;
  }, [navigate]);

  // Back on the front page, focus moves to its heading (A11Y-3).
  useEffect(() => {
    if (view.kind === 'home' && returnedHome.current) {
      returnedHome.current = false;
      document.getElementById('list-heading')?.focus();
    }
  }, [view]);

  useEffect(() => {
    const controller = new AbortController();
    getMemberSession(controller.signal).then(setMember).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        console.error('Unable to load the member session', error);
        setMember(null);
      }
    });
    return () => controller.abort();
  }, []);

  async function signOutEverywhere() {
    setConfirmSignOutEverywhere(false);
    notices.clear();
    try {
      await memberSignOut(true);
      setMember(null);
      notices.show('success', translations.signedOutEverywhere);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        // This device's session had already ended, so the server signed out none of the others.
        setMember(null);
        notices.show('error', translations.signOutEverywhereEnded);
      } else {
        notices.show('error', errorText(error, translations));
      }
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<PublicSettings>('/api/settings/public', { signal: controller.signal })
      .then(setPublicSettings)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) console.error('Unable to load the public settings', error);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    try {
      settingsStore.save(settings);
    } catch (error: unknown) {
      console.error('Unable to save the display settings', error);
    }
  }, [settings]);

  useEffect(() => {
    applyDisplaySettings(settings);
    document.title = publicSettings.siteTitle || translations.productName;
  }, [settings, translations.productName, publicSettings.siteTitle]);

  /** Who reads: the front page and articles load again when it changes (sign-in, sign-out, plan §3). */
  const readerKey = member ? `${member.id}:${member.securityLevel}` : member === null ? 'visitor' : 'pending';
  const onLoginPage = view.kind === 'page' && view.page === 'login';
  const writer = canWrite(member);
  const offsetMinutes = resolveTimeZone(settings.timeZone).offsetMinutes;
  const countLabel = (label: string, count: number | null | undefined) => (count ? formatTranslation(translations.countedLink, { label, count }) : label);
  const writingPage = view.kind === 'write' || (view.kind === 'page' && view.page === 'images');
  // The header dialogs (#55, plan §15.2). A former page's link (`?page=categories`, `stats`) opens its dialog over the
  // front page while the address keeps it; closing it goes to `/`.
  const chief = member ? roleAtLeast(member.role, 'Chief Editor') : false;
  const linkDialog = dialogOfView(view);
  const linkAllowed = linkDialog?.kind === 'stats' || (linkDialog?.kind === 'categories' && chief);
  const dialog = linkDialog && linkAllowed ? linkDialog : headerDialog;
  const closeDialog = () => {
    setHeaderDialog(null);
    if (linkDialog) {
      setAddress('replaceState', '/');
      setView({ kind: 'home' });
    }
  };
  // What waits for the member's moderation, for the list toolbar's Moderation button (#60).
  const moderationCount = (counts?.review ?? 0) + (counts?.deletionRequests ?? 0);
  // A writer's articles sent back to them (plan §15.1): shown only while there are some, as a shortcut to the list
  // filtered to Author: Me and Changes requested.
  const sentBack = writer ? counts?.changesRequested ?? 0 : 0;
  const sentBackView: View = { kind: 'search', filters: { ...emptyFilters(), author: 'me', status: 'changes_requested' } };
  const sentBackLabel = countLabel(translations.changesRequestedLink, sentBack);
  // A visitor whose address asks for members' articles (a Status or Author filter, as the former review and My articles
  // links and Discord's staff messages carry) or for Categories is asked to sign in, not shown the front page.
  const needsSignIn = member === null && ((view.kind === 'search' && (view.filters.status !== '' || view.filters.author !== ''))
    || linkDialog?.kind === 'categories');
  const showList = view.kind === 'home' || view.kind === 'search' || linkDialog !== null;
  const listProps = member ? {
    member, translations, locale: settings.locale, offsetMinutes, onEdit: openWrite, onChanged: refreshCounts,
    publicUrl: publicSettings.publicUrl,
  } : null;
  const readingProps = {
    translations, locale: settings.locale, showLevel: member != null, onOpenArticle: openArticle, onOpenAuthor: openAuthor,
  };
  /** The Atom feed exists only with `site.publicUrl` (#10). */
  const hasFeed = publicSettings.publicUrl !== null;
  const footerEntries: FooterEntry[] = [];
  if (hasFeed) footerEntries.push({ label: translations.atomFeed, href: '/api/articles.atom', type: 'application/atom+xml' });
  // Embed headlines (#36): only while some site may frame the embed (`embed.allowedOrigins`, EMB-2).
  if (publicSettings.embedOrigins.length > 0) {
    footerEntries.push({
      label: translations.embedHeadlines, dialog: { id: 'embed-dialog', open: showEmbed }, onClick: () => setShowEmbed(true),
    });
  }
  let account: HeaderAccount | undefined;
  if (member) {
    account = {
      name: member.displayName, role: translations[`role.${member.role}`],
      dialog: { id: 'account-dialog', open: showAccount }, onOpen: () => setShowAccount(true),
    };
  } else if (member === null) {
    account = { signInHref: pageHref('login'), onSignIn: openSignIn, current: onLoginPage };
  }
  const headerButtons = (
    <>
      {writer && (
        <HeaderButton icon={<PenIcon />} label={translations.writeArticle} href={writeHref(null)} onNavigate={() => openWrite(null)}
          current={view.kind === 'write' && view.id === null} />
      )}
      {writer && (
        <HeaderButton icon={<UploadIcon />} label={translations.importArticles} dialog={{ id: 'import-dialog', open: showImport }}
          onClick={() => setShowImport(true)} />
      )}
      {sentBack > 0 && (
        <HeaderButton icon={<UndoIcon />} label={sentBackLabel} count={sentBack} href={viewHref(sentBackView)}
          onNavigate={() => navigate(sentBackView)} current={view.kind === 'search' && viewHref(view) === viewHref(sentBackView)} />
      )}
      {chief && (
        <HeaderButton icon={<TagIcon />} label={translations.categoriesHeading}
          dialog={{ id: 'categories-dialog', open: dialog?.kind === 'categories' }} onClick={() => setHeaderDialog({ kind: 'categories' })} />
      )}
      <HeaderButton icon={<ChartIcon />} label={translations.statsHeading} dialog={{ id: 'stats-dialog', open: dialog?.kind === 'stats' }}
        onClick={() => setHeaderDialog({ kind: 'stats' })} />
    </>
  );

  return (
    <SiteFrame
      t={translations}
      productName={translations.productName}
      onHome={showHome}
      buttons={headerButtons}
      account={account}
      supportUrl={linkOrNull(publicSettings.supportUrl)}
      settings={{ dialog: { id: 'settings-dialog', open: showSettings }, onOpen: () => setShowSettings(true) }}
      footerEntries={footerEntries}
      view={viewHref(view)}
      dialogs={<>
        {dialog?.kind === 'categories' && chief && (
          <Dialog t={translations} id="categories-dialog" title={translations.categoriesHeading} icon={<TagIcon />} onClose={closeDialog}>
            <CategoriesPanel translations={translations} />
          </Dialog>
        )}

        {showImport && member && (
          <ImportDialog
            translations={translations}
            locale={settings.locale}
            maxLevel={member.securityLevel}
            publicUrl={publicSettings.publicUrl}
            onClose={(imported) => {
              setShowImport(false);
              if (imported > 0) {
                refreshCounts();
                setReloadKey((key) => key + 1);
                // In the notification bar: the Import dialog opens over any view, the List or not.
                notices.show('success', formatTranslation(translations.importedDrafts, { count: imported }));
              }
            }}
          />
        )}

        {dialog?.kind === 'stats' && readerKey !== 'pending' && (
          <StatsDialog readerKey={readerKey} translations={translations} locale={settings.locale} onSearch={openSearch}
            onOpenAuthor={openAuthor} publishedOnly={statusesFor(member?.role ?? null).length > 0} onClose={closeDialog} />
        )}

        {showEmbed && (
          <EmbedDialog translations={translations} locale={settings.locale} publicUrl={publicSettings.publicUrl}
            origins={publicSettings.embedOrigins} onClose={() => setShowEmbed(false)} />
        )}

        {showAccount && member && (
          <AccountDialog
            member={member}
            translations={translations}
            onClose={() => setShowAccount(false)}
            onChanged={setMember}
            onSignedOut={() => {
              setShowAccount(false);
              setMember(null);
              notices.show('success', translations.signedOut);
            }}
            onSignOutEverywhere={() => {
              setShowAccount(false);
              setConfirmSignOutEverywhere(true);
            }}
            iamUrl={linkOrNull(publicSettings.iam.url ?? '') ?? undefined}
            onMyImages={writer && publicSettings.uploads.membersManage ? () => { setShowAccount(false); openPage('images'); } : undefined}
          />
        )}

        {confirmSignOutEverywhere && (
          <ConfirmDialog
            title={translations.signOutEverywhere}
            text={translations.confirmSignOutEverywhere}
            confirmLabel={translations.signOutEverywhere}
            cancelLabel={translations.cancel}
            onConfirm={() => void signOutEverywhere()}
            onCancel={() => setConfirmSignOutEverywhere(false)}
          />
        )}

        {showSettings && (
          <SettingsDialog t={translations} productName={translations.productName} store={settingsStore} settings={settings}
            onChange={setSettings} onClose={() => setShowSettings(false)} />
        )}
      </>}
    >
      {onLoginPage ? (
        <SignInPage
          translations={translations}
          agtSignIn={publicSettings.iam.signIn}
          iamUrl={linkOrNull(publicSettings.iam.url ?? '') ?? undefined}
          rememberMe={publicSettings.rememberMe.enabled}
          onSignedIn={(signedIn) => {
            setMember(signedIn);
            const back = returnAfterSignIn.current;
            if (back) navigate(back);
            else showHome();
            notices.show('success', formatTranslation(translations.signedInAs, { name: signedIn.displayName }));
          }}
        />
      ) : writingPage && member === undefined ? (
        <p className="loading-note" role="status">{translations.loadingArticles}</p>
      ) : writingPage && (!writer || !listProps) ? (
        <section className="state-panel" aria-labelledby="writing-denied">
          <h1 id="writing-denied" tabIndex={-1}>{translations.writingUnavailableHeading}</h1>
          <p>{member ? translations.writingNotAllowed : translations.writingSignIn}</p>
          {!member && <p><NavLink href={pageHref('login')} onNavigate={openSignIn}>{translations.signIn}</NavLink></p>}
        </section>
      ) : view.kind === 'write' && member ? (
        <WritePage
          key={writeKey}
          id={view.id}
          member={member}
          translations={translations}
          locale={settings.locale}
          offsetMinutes={offsetMinutes}
          onCreated={((pageKey) => (id: string) => {
            // A first save that ends after the member left this page changes nothing: they are elsewhere now.
            if (writeKeyRef.current !== pageKey) return;
            // The same page goes on editing the saved draft (same key); the header's Write an article starts anew.
            setAddress('replaceState', writeHref(id));
            setView({ kind: 'write', id });
          })(writeKey)}
          onChanged={refreshCounts}
          onDone={(message) => { navigate({ kind: 'search', filters: { ...emptyFilters(), author: 'me' } }); notices.show('success', message); }}
          maxImageBytes={publicSettings.uploads.maxImageBytes}
        />
      ) : view.kind === 'page' && view.page === 'images' && listProps ? (
        <MyImagesPage translations={translations} locale={settings.locale} offsetMinutes={offsetMinutes} />
      ) : view.kind === 'author' ? (
        readerKey !== 'pending' && <AuthorPage key={view.id} {...readingProps} id={view.id} readerKey={readerKey} onHome={showHome} />
      ) : view.kind === 'article' ? (
        readerKey !== 'pending' && (
          <ArticlePage
            id={view.id}
            readerKey={readerKey}
            pinToolbar={settings.pinToolbar === true}
            onPinToolbar={pinToolbar}
            translations={translations}
            locale={settings.locale}
            offsetMinutes={offsetMinutes}
            showLevel={member != null}
            onHome={showHome}
            onOpenAuthor={openAuthor}
            publicUrl={publicSettings.publicUrl}
            writer={writer}
            onEdit={openWrite}
          />
        )
      ) : needsSignIn ? (
        <section className="state-panel" aria-labelledby="list-sign-in">
          <h1 id="list-sign-in" tabIndex={-1}>{translations.listSignInHeading}</h1>
          <p>{translations.listSignIn}</p>
          <p>
            <a className="button button-primary" href={viewHref({ kind: 'page', page: 'login' })}
              onClick={(event) => {
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                const back = view;
                openSignIn();
                returnAfterSignIn.current = back;
              }}>{translations.signIn}</a>
          </p>
        </section>
      ) : showList && readerKey !== 'pending' ? (
        <ArticlesPane
          {...readingProps}
          filters={view.kind === 'search' ? view.filters : emptyFilters()}
          member={member ?? null}
          readerKey={readerKey}
          reloadKey={reloadKey}
          offsetMinutes={offsetMinutes}
          onFilters={openSearch}
          onEdit={openWrite}
          onChanged={refreshCounts}
          publicUrl={publicSettings.publicUrl}
          moderationCount={moderationCount}
          pinToolbar={settings.pinToolbar === true}
          onPinToolbar={pinToolbar}
        />
      ) : (
        <p className="loading-note" role="status">{translations.loadingArticles}</p>
      )}
    </SiteFrame>
  );
}

export default App;
