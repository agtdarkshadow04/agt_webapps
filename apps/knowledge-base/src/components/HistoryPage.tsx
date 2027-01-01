import { useEffect, useState } from 'react';
import { ApiError } from '@agt/core/lib/client';
import { formatTimestamp } from '@agt/core/lib/datetime';
import { errorText } from '@agt/core/lib/errors';
import type { MemberSession } from '@agt/core/lib/members';
import { formatTranslation } from '@agt/core/lib/translations';
import { ActionBar, ActionBarSpace } from '@agt/core/ui/ActionBar';
import { Chip } from '@agt/core/ui/Chip';
import { ConfirmDialog } from '@agt/core/ui/Dialog';
import { ChevronLeftIcon, UndoIcon } from '@agt/core/ui/Icons';
import { QuietButton, QuietLink } from '@agt/core/ui/QuietButton';
import { TitleBar } from '@agt/core/ui/TitleBar';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { getVersion, listVersions, restoreVersion } from '../lib/articleApi';
import { isModerator } from '../lib/articles';
import type { ArticleVersion, VersionPage } from '../lib/articles';
import { articleHref } from '../lib/pages';
import type { Translations } from '../translations';
import { Comparison } from './Comparison';
import { MissingArticle } from './MissingArticle';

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
          {compared?.from.version === pair.from && compared.to.version === pair.to && <Comparison t={t} {...compared} names={[numbered(compared.from.version), numbered(compared.to.version)]} />}
        </section>
      </div>
      {asking && (
        <ConfirmDialog title={restoreLabel} confirmLabel={restoreLabel} cancelLabel={t.cancel} onConfirm={() => void restore()} onCancel={() => setAsking(false)}
          text={formatTranslation(t.confirmRestoreVersion, { version: chosen.version, level: t[`securityLevel.${chosen.securityLevel}`] })} />
      )}
    </section>
  );
}
