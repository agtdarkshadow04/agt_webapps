import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { ApiError } from '@agt/core/lib/client';
import { formatTimestamp } from '@agt/core/lib/datetime';
import { errorText } from '@agt/core/lib/errors';
import type { MemberSession } from '@agt/core/lib/members';
import { formatTranslation } from '@agt/core/lib/translations';
import { ActionBar, ActionBarSpace } from '@agt/core/ui/ActionBar';
import { Chip } from '@agt/core/ui/Chip';
import { ConfirmDialog } from '@agt/core/ui/Dialog';
import { ChevronLeftIcon, UndoIcon } from '@agt/core/ui/Icons';
import { SafeImage } from '@agt/core/ui/Markdown';
import { QuietButton, QuietLink } from '@agt/core/ui/QuietButton';
import { TextDiff } from '@agt/core/ui/TextDiff';
import { TitleBar } from '@agt/core/ui/TitleBar';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { getVersion, listVersions, restoreVersion } from '../lib/articleApi';
import { isModerator } from '../lib/articles';
import type { ArticleVersion, VersionPage } from '../lib/articles';
import { articleHref } from '../lib/pages';
import type { Translations } from '../translations';
import { MissingArticle } from './MissingArticle';
import { TagChip } from './TagChip';

interface HistoryPageProps {
  t: Translations;
  locale: string;
  offsetMinutes: number;
  id: string;
  member: MemberSession;
  pinned: boolean;
  onPin: (pinned: boolean) => void;
  onHome: () => void;
  onArticle: () => void;
  onRestored: (version: number) => void;
}

type Pair = { from: number; to: number };

/** The versions of an article, and what changed between any two of them. Moderators bring one back. */
export function HistoryPage({ t, locale, offsetMinutes, id, member, pinned, onPin, onHome, onArticle, onRestored }: HistoryPageProps) {
  const [history, setHistory] = useState<VersionPage | null>(null);
  const [pair, setPair] = useState<Pair>({ from: 0, to: 0 });
  const [compared, setCompared] = useState<{ from: ArticleVersion; to: ArticleVersion } | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const notices = usePageNotices();

  useEffect(() => {
    const controller = new AbortController();
    listVersions(id, null, controller.signal).then((page) => {
      setHistory(page);
      // First what the last change was.
      const [newest, before = newest] = page.items;
      if (newest) setPair({ from: before.version, to: newest.version });
    }).catch((error: unknown) => { if (!controller.signal.aborted) setFailure(error); });
    return () => controller.abort();
  }, [id]);

  useEffect(() => {
    if (pair.to === 0) return undefined;
    const controller = new AbortController();
    notices.clear();
    Promise.all([getVersion(id, pair.from, controller.signal), getVersion(id, pair.to, controller.signal)])
      .then(([from, to]) => setCompared({ from, to }))
      .catch((error: unknown) => { if (!controller.signal.aborted) notices.show('error', errorText(error, t)); });
    return () => controller.abort();
  }, [id, pair]);

  async function loadMore({ items, nextCursor }: VersionPage) {
    setBusy(true);
    try {
      const page = await listVersions(id, nextCursor);
      setHistory({ items: [...items, ...page.items], nextCursor: page.nextCursor });
    } catch (error) {
      notices.show('error', errorText(error, t));
    } finally {
      setBusy(false);
    }
  }

  if (failure instanceof ApiError && failure.status === 404) return <MissingArticle t={t} onHome={onHome} />;
  if (failure !== null) return <p className="error-note" role="alert">{errorText(failure, t)}</p>;
  if (!history) return <p className="loading-note" role="status">{t.loading}</p>;

  // The current version is at the reader's level, since they may read the article.
  const { items } = history;
  const current = items[0];
  const chosen = items.find(({ version }) => version === pair.from)!;

  async function restore() {
    setAsking(false);
    setBusy(true);
    try {
      await restoreVersion(id, chosen.version, current.version);
      onRestored(chosen.version);
    } catch (error) {
      notices.show('error', errorText(error, t));
      setBusy(false);
    }
  }

  const numbered = (version: number) => formatTranslation(t.versionNumber, { version });
  const time = (value: string) => formatTimestamp(value, locale, offsetMinutes);
  const select = (side: keyof Pair, label: string) => (
    <label className="version-select">
      <span>{label}</span>
      <select value={pair[side]} onChange={(event) => setPair({ ...pair, [side]: Number(event.target.value) })}>
        {items.map(({ version }) => <option key={version} value={version}>{numbered(version)}</option>)}
      </select>
    </label>
  );
  const restoreLabel = formatTranslation(t.restoreVersion, { version: chosen.version });
  return (
    <section aria-labelledby="history-title">
      <TitleBar id="history-title" title={formatTranslation(t.historyOf, { title: current.title })} />
      <ActionBar t={t} label={t.history} pinned={pinned} onPin={onPin}>
        <QuietLink icon={<ChevronLeftIcon />} label={t.backToArticle} href={articleHref(id)} onNavigate={onArticle} />
        {select('from', t.earlierVersion)}
        {select('to', t.laterVersion)}
        {isModerator(member) && (
          <>
            <ActionBarSpace />
            <QuietButton main icon={<UndoIcon />} label={restoreLabel} disabled={busy || chosen.current} onClick={() => setAsking(true)} />
          </>
        )}
      </ActionBar>
      <div className="history">
        <section aria-labelledby="versions-title">
          <h2 id="versions-title">{t.versions}</h2>
          <ol className="version-list">
            {items.map(({ version, updatedAt, updatedBy }, index) => (
              <li key={version}>
                {/* What this version changed. */}
                <button type="button" aria-current={pair.to === version || undefined}
                  onClick={() => setPair({ from: items[index + 1]?.version ?? version, to: version })}>
                  <strong>{numbered(version)}</strong>
                  {version === current.version && <Chip tone="info">{t.currentVersion}</Chip>}
                  <span><time dateTime={updatedAt}>{time(updatedAt)}</time> · {updatedBy}</span>
                </button>
              </li>
            ))}
          </ol>
          {history.nextCursor !== null && (
            <button type="button" className="button button-secondary" disabled={busy} onClick={() => void loadMore(history)}>{t.loadMore}</button>
          )}
        </section>
        <section aria-labelledby="comparison-title" aria-live="polite">
          <h2 id="comparison-title">{formatTranslation(t.comparison, pair)}</h2>
          {compared?.from.version === pair.from && compared.to.version === pair.to && <Comparison t={t} {...compared} />}
        </section>
      </div>
      {asking && (
        <ConfirmDialog title={restoreLabel} confirmLabel={restoreLabel} cancelLabel={t.cancel} onConfirm={() => void restore()} onCancel={() => setAsking(false)}
          text={formatTranslation(t.confirmRestoreVersion, { version: chosen.version, level: t[`securityLevel.${chosen.securityLevel}`] })} />
      )}
    </section>
  );
}

/** Only what differs. */
function Comparison({ t, from, to }: { t: Translations; from: ArticleVersion; to: ArticleVersion }) {
  const tags = ({ tags: list }: ArticleVersion) => (list.length > 0 ? <span className="chips">{list.map((tag) => <TagChip key={tag.id} tag={tag} />)}</span> : t.none);
  const thumbnail = ({ thumbnail: src }: ArticleVersion) => (src ? <SafeImage key={src} className="thumbnail" src={src} alt={t.thumbnail} fallbackAlt={t.thumbnail} /> : t.none);
  const ids = ({ tags: list }: ArticleVersion) => list.map((tag) => tag.id).join();
  const facts: { label: string; from: ReactNode; to: ReactNode }[] = [
    ...(from.title !== to.title ? [{ label: t.fieldTitle, from: from.title, to: to.title }] : []),
    ...(from.securityLevel !== to.securityLevel
      ? [{ label: t.accountSecurityLevel, from: t[`securityLevel.${from.securityLevel}`], to: t[`securityLevel.${to.securityLevel}`] }] : []),
    ...(ids(from) !== ids(to) ? [{ label: t.tags, from: tags(from), to: tags(to) }] : []),
    ...(from.thumbnail !== to.thumbnail ? [{ label: t.thumbnail, from: thumbnail(from), to: thumbnail(to) }] : []),
    ...(['pinned', 'protected', 'verified'] as const).filter((flag) => from[flag] !== to[flag])
      .map((flag) => ({ label: t[flag], from: from[flag] ? t.yes : t.no, to: to[flag] ? t.yes : t.no })),
  ];
  if (facts.length === 0 && from.body === to.body) return <p>{t.sameVersions}</p>;
  return (
    <>
      {facts.length > 0 && (
        <table className="version-facts">
          <thead>
            <tr>
              <td />
              {[from, to].map(({ version }) => <th key={version} scope="col">{formatTranslation(t.versionNumber, { version })}</th>)}
            </tr>
          </thead>
          <tbody>
            {facts.map((fact) => <tr key={fact.label}><th scope="row">{fact.label}</th><td>{fact.from}</td><td>{fact.to}</td></tr>)}
          </tbody>
        </table>
      )}
      {from.body !== to.body && (
        <>
          <h3>{t.fieldBody}</h3>
          <p className="field-help">{t.diffLegend}</p>
          <TextDiff t={t} before={from.body} after={to.body} />
        </>
      )}
    </>
  );
}
