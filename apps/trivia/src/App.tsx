import { useCallback, useEffect, useRef, useState } from 'react';
import { agtAccounts, agtSignIn } from '@agt/agt-sign-in/ui/agtAccount';
import { resolveTimeZone } from '@agt/core/lib/displaySettings';
import { defaultPublicSettings } from '@agt/core/lib/publicSettings';
import { formatTranslation } from '@agt/core/lib/translations';
import { safeHttpUrl } from '@agt/core/lib/urls';
import { ConfirmDialog } from '@agt/core/ui/Dialog';
import { HeaderButton } from '@agt/core/ui/HeaderButton';
import { ChartIcon, PenIcon, TrophyIcon } from '@agt/core/ui/Icons';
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
import { CategoriesPage } from './components/CategoriesPage';
import { CategoryPage } from './components/CategoryPage';
import { DailyPage } from './components/DailyPage';
import { HomePage } from './components/HomePage';
import { ManageCategories } from './components/ManageCategories';
import { QuestionPage } from './components/QuestionPage';
import { QuestionsPage } from './components/QuestionsPage';
import { RankedPage } from './components/RankedPage';
import { ScoresPage } from './components/ScoresPage';
import { WriteQuestionPage } from './components/WriteQuestionPage';
import type { PublicCategory, PublicSettings } from './lib/api';
import { HOME, PLAY, QUESTIONS, viewFromSearch, viewHref } from './lib/pages';
import type { View } from './lib/pages';
import { canWrite, isReviewer } from './lib/questionAccess';
import { getQuestionCounts } from './lib/questionApi';
import { EVERY_QUESTION } from './lib/questionFilters';
import type { QuestionFilters } from './lib/questionFilters';
import type { QuestionCounts } from './lib/questions';
import { listCategories } from './lib/quizApi';
import { settingsStore } from './lib/settings';
import { getTranslations } from './translations';

const DEFAULT_PUBLIC_SETTINGS: PublicSettings = {
  ...defaultPublicSettings('AGT Galactic Trivia'), iam: { signIn: false }, quiz: { shortLength: 10, longLength: 30 }, ranked: false,
};

/** The public site: the core's frame around the page that the address names. */
function App() {
  const [settings, setSettings] = useDisplaySettings(settingsStore);
  const publicSettings = usePublicSettings(DEFAULT_PUBLIC_SETTINGS);
  /** Undefined until the server has said who is signed in, null for a visitor. */
  const [member, setMember] = useMemberSession();
  const inProgress = useRef(false);
  /** Where the player wanted to go during a quiz, until they have decided. */
  const [leave, setLeave] = useState<(() => void) | null>(null);
  const { view, visit, navigation } = useView<View>({
    fromSearch: viewFromSearch, toHref: viewHref,
    hold: (go) => {
      if (inProgress.current) setLeave(() => go);
      return inProgress.current;
    },
  });
  const [showSettings, setShowSettings] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [managing, setManaging] = useState(false);
  const [categories, setCategories] = useState<PublicCategory[] | null>(null);
  const [categoryChanges, setCategoryChanges] = useState(0);
  const [failure, setFailure] = useState<unknown>(null);
  const [counts, setCounts] = useState<QuestionCounts | null>(null);
  /** Where a visitor wanted to go before signing in. */
  const afterSignIn = useRef<View>(HOME);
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

  const writes = Boolean(member && canWrite(member));
  const refreshCounts = useCallback(() => {
    if (!writes) setCounts(null);
    // Without them, the buttons only lack their numbers.
    else getQuestionCounts().then(setCounts).catch(() => {});
  }, [writes, member?.id]);
  useEffect(refreshCounts, [refreshCounts]);

  // Each visit of the categories looks for new questions.
  const needsCategories = view.kind === 'play' || view.kind === 'category';
  useEffect(() => {
    if (!needsCategories) return undefined;
    const controller = new AbortController();
    listCategories(controller.signal).then((found) => {
      setCategories(found);
      setFailure(null);
    })
      .catch((error: unknown) => { if (!controller.signal.aborted) setFailure(error); });
    return () => controller.abort();
  }, [needsCategories, visit, categoryChanges]);

  // A link names a category in any spelling, and one that cannot be played leads to the others.
  const code = view.kind === 'category' ? view.shortName : null;
  const category = code === null ? undefined : categories?.find(({ shortName }) => shortName.toLowerCase() === code.toLowerCase());
  useEffect(() => {
    if (code === null || !categories || inProgress.current) return;
    if (!category?.questionCount) {
      navigation.replace(PLAY);
      notices.show('info', formatTranslation(category ? t.emptyCategory : t.unknownCategory, { code }));
    } else if (category.shortName !== code) navigation.replace({ kind: 'category', shortName: category.shortName });
  }, [code, category, categories, navigation]);

  /** The browser asks before it closes or reloads the page. */
  const onInProgress = useCallback((now: boolean) => { inProgress.current = now; }, []);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (inProgress.current) event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  const openHome = () => navigation.open(HOME);
  const openCategories = () => navigation.open(PLAY);
  const openRanked = () => navigation.open({ kind: 'ranked' });
  const openCategory = (shortName: string) => navigation.open({ kind: 'category', shortName });
  const openQuestions = (filters: QuestionFilters = EVERY_QUESTION) => navigation.open({ kind: 'questions', filters });
  const openQuestion = (id: string) => navigation.open({ kind: 'question', id });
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

  function page() {
    const list = { t, locale, signedIn: Boolean(member), categories, failure, ...toolbar, onOpen: ({ shortName }: PublicCategory) => openCategory(shortName),
      onManage: member && isReviewer(member) ? () => setManaging(true) : null };
    switch (view.kind) {
      case 'home':
        return (
          <HomePage key={`${visit} ${member?.id}`} t={t} locale={locale} offsetMinutes={offsetMinutes} onCategories={openCategories} onCategory={openCategory}
            onDaily={() => navigation.open({ kind: 'daily' })} onRanked={openRanked} />
        );
      case 'play': return <CategoriesPage {...list} q={view.q} onSearch={(q) => navigation.open({ kind: 'play', q })} />;
      case 'category':
        if (failure !== null && !category) return <CategoriesPage {...list} q="" onSearch={openCategories} />;
        if (!category) return <p className="loading-note" role="status">{t.loading}</p>;
        return (
          <CategoryPage key={visit} t={t} locale={locale} category={category} settings={publicSettings} member={member} onCategories={openCategories}
            onSignIn={() => openSignIn(view)} onInProgress={onInProgress} />
        );
      case 'daily':
        if (member === undefined) break;
        return (
          <DailyPage key={`${visit} ${member?.id}`} t={t} locale={locale} offsetMinutes={offsetMinutes} member={member} publicUrl={publicSettings.publicUrl}
            onSignIn={() => openSignIn(view)} onInProgress={onInProgress} />
        );
      case 'ranked':
        if (member === undefined) break;
        return (
          <RankedPage key={`${visit} ${member?.id}`} t={t} locale={locale} offsetMinutes={offsetMinutes} onSignIn={() => openSignIn(view)} onInProgress={onInProgress} />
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
    if (member === undefined) return <p className="loading-note" role="status">{t.loading}</p>;
    if (member === null) {
      return (
        <section className="state-panel" aria-labelledby="members-only">
          <h1 id="members-only">{t.membersOnly}</h1>
          <p>{view.kind === 'scores' ? t.signInForScores : view.kind === 'images' ? t.signInForImages : t.signInForQuestions}</p>
          <p><NavLink className="back-link" href={viewHref({ kind: 'login' })} onNavigate={() => openSignIn(view)}>{t.signIn}</NavLink></p>
        </section>
      );
    }
    if (view.kind === 'scores') return <ScoresPage t={t} locale={locale} offsetMinutes={offsetMinutes} onCategory={openCategory} />;
    if (view.kind === 'questions' || view.kind === 'question' || view.kind === 'write') {
      if (!canWrite(member)) {
        return (
          <section className="state-panel" aria-labelledby="editors-only">
            <h1 id="editors-only">{t.questions}</h1>
            <p>{t.editorsOnly}</p>
          </section>
        );
      }
      if (view.kind === 'questions') {
        return (
          <QuestionsPage key={visit} t={t} locale={locale} offsetMinutes={offsetMinutes} filters={view.filters}
            review={isReviewer(member) ? { waiting: counts?.pending ?? 0, reported: counts?.reported ?? 0 } : null} {...toolbar}
            onFilters={openQuestions} onOpen={openQuestion} onNew={() => navigation.open({ kind: 'write', id: null })} />
        );
      }
      if (view.kind === 'question') {
        return (
          <QuestionPage key={visit} t={t} locale={locale} offsetMinutes={offsetMinutes} id={view.id} {...toolbar}
            onEdit={() => navigation.open({ kind: 'write', id: view.id })} onQuestions={() => openQuestions()} onChanged={refreshCounts}
            onDeleted={(done) => { navigation.replace(QUESTIONS); notices.show('success', done); }} />
        );
      }
      return (
        <WriteQuestionPage key={visit} t={t} locale={locale} member={member} id={view.id} maxImageBytes={publicSettings.uploads.maxImageBytes} onChanged={refreshCounts}
          onCreated={(id) => navigation.replace({ kind: 'write', id })}
          onDone={(id, done) => { openQuestion(id); notices.show('success', done); }} />
      );
    }
    return (
      <MyImagesPage t={t} locale={locale} offsetMinutes={offsetMinutes}
        useLabel={({ targetType }) => (targetType === 'category' ? t.categoryCover : t.question)} />
    );
  }

  /** For a Moderator what waits for review or was reported, for an Editor what was rejected. */
  const todo = !counts ? 0 : counts.pending === null ? counts.rejected : counts.pending + (counts.reported ?? 0);

  return (
    <SiteFrame t={t} productName={t.productName} onHome={openHome} account={account} view={viewHref(view)}
      buttons={(
        <>
          {publicSettings.ranked && (
            <HeaderButton icon={<TrophyIcon />} label={t.ranked} href={viewHref({ kind: 'ranked' })} onNavigate={openRanked} current={view.kind === 'ranked'} />
          )}
          {member && (
            <HeaderButton icon={<ChartIcon />} label={t.myScores} href={viewHref({ kind: 'scores' })} onNavigate={() => navigation.open({ kind: 'scores' })} current={view.kind === 'scores'} />
          )}
          {writes && (
            <HeaderButton icon={<PenIcon />} href={viewHref(QUESTIONS)} onNavigate={() => openQuestions()} current={view.kind === 'questions'}
              label={todo ? formatTranslation(t.countedLink, { label: t.questions, count: todo }) : t.questions} count={todo} />
          )}
        </>
      )}
      supportUrl={safeHttpUrl(publicSettings.supportUrl)}
      settings={{ dialog: { id: 'settings-dialog', open: showSettings }, onOpen: () => setShowSettings(true) }}
      dialogs={(
        <>
          <MemberAccount t={t} id="account-dialog" member={member} open={showAccount} onClose={() => setShowAccount(false)} onMember={setMember}
            roleName={({ role }) => t[`role.${role}`]} securityLevels={false} otherAccounts={agtAccounts(t, iamUrl)}>
            {publicSettings.uploads.membersManage && writes && (
              <NavLink href={viewHref({ kind: 'images' })} onNavigate={() => { setShowAccount(false); navigation.open({ kind: 'images' }); }}>{t.myImages}</NavLink>
            )}
          </MemberAccount>
          {managing && (
            <ManageCategories t={t} locale={locale} maxImageBytes={publicSettings.uploads.maxImageBytes} onClose={() => setManaging(false)}
              onChanged={() => setCategoryChanges((count) => count + 1)} />
          )}
          {leave && (
            <ConfirmDialog cancelLabel={t.keepPlaying} onCancel={() => setLeave(null)}
              {...(view.kind === 'ranked'
                ? { title: t.leaveRunTitle, text: t.leaveRunText, confirmLabel: t.leaveRun }
                : { title: t.leaveQuizTitle, text: t.leaveQuizText, confirmLabel: t.leaveQuiz })}
              onConfirm={() => {
                setLeave(null);
                inProgress.current = false;
                leave();
              }} />
          )}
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
