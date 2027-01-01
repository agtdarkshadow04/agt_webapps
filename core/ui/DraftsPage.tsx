import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { formatTimestamp } from '../lib/datetime';
import { discardDraft, listDrafts } from '../lib/drafts';
import type { DraftItem } from '../lib/drafts';
import { errorText } from '../lib/errors';
import type { CoreTranslations } from '../lib/translations';
import { Card, CardList } from './Cards';
import { Chip } from './Chip';
import { ConfirmDialog } from './Dialog';
import { TitleBar } from './TitleBar';
import { usePageNotices } from './usePageNotices';

interface DraftsPageProps {
  t: CoreTranslations;
  locale: string;
  offsetMinutes: number;
  /** The address where the member goes on writing. */
  href: (draft: DraftItem) => string;
  onOpen: (draft: DraftItem) => void;
  /** One was discarded. */
  onChanged: () => void;
  /** The app's own words below the introduction, such as where its other unfinished work is. */
  children?: ReactNode;
}

/** What the member has begun to write and not saved yet. Nobody else sees it. */
export function DraftsPage({ t, locale, offsetMinutes, href, onOpen, onChanged, children }: DraftsPageProps) {
  const [drafts, setDrafts] = useState<DraftItem[] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [asking, setAsking] = useState<DraftItem | null>(null);
  const notices = usePageNotices();

  useEffect(() => {
    const controller = new AbortController();
    listDrafts(null, controller.signal).then(setDrafts).catch((error: unknown) => { if (!controller.signal.aborted) setFailure(error); });
    return () => controller.abort();
  }, []);

  async function discard({ id }: DraftItem) {
    setAsking(null);
    notices.clear();
    try {
      await discardDraft(id);
      setDrafts((now) => now && now.filter((draft) => draft.id !== id));
      notices.show('success', t.draftDiscarded);
      onChanged();
    } catch (error) {
      notices.show('error', errorText(error, t));
    }
  }

  return (
    <section aria-labelledby="drafts-title">
      <TitleBar id="drafts-title" title={t.myDrafts} />
      <p>{t.myDraftsIntro}</p>
      {children}
      {failure !== null && <p className="error-note" role="alert">{errorText(failure, t)}</p>}
      {!drafts && failure === null && <p className="loading-note" role="status">{t.loadingDrafts}</p>}
      {drafts?.length === 0 && <p>{t.noDrafts}</p>}
      {drafts && drafts.length > 0 && (
        <CardList rows>
          {drafts.map((draft) => (
            <Card key={draft.id} title={draft.title.trim() || t.untitledDraft} href={href(draft)} onOpen={() => onOpen(draft)}
              chips={<Chip>{draft.target ? t.draftOfChange : t.draftOfNew}</Chip>}
              facts={<time dateTime={draft.updatedAt}>{formatTimestamp(draft.updatedAt, locale, offsetMinutes)}</time>}
              actions={<button type="button" className="button danger" onClick={() => setAsking(draft)}>{t.discardDraft}</button>} />
          ))}
        </CardList>
      )}
      {asking && (
        <ConfirmDialog title={t.discardDraft} text={t.discardDraftText} confirmLabel={t.discardDraft} cancelLabel={t.cancel}
          onConfirm={() => void discard(asking)} onCancel={() => setAsking(null)} />
      )}
    </section>
  );
}
