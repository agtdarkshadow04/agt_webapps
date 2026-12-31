import { useMemo, useRef, useState } from 'react';
import { downloadBlob } from '@agt/core/lib/download';
import { errorText } from '@agt/core/lib/errors';
import { formatTranslation } from '@agt/core/lib/translations';
import { ConfirmDialog, Dialog } from '@agt/core/ui/Dialog';
import { BookmarkIcon } from '@agt/core/ui/Icons';
import { NavLink } from '@agt/core/ui/NavLink';
import { SearchField } from '@agt/core/ui/SearchField';
import { readBookmarks, withoutLegacyIds, writeBookmarks } from '../lib/bookmarks';
import { formatAt } from '../lib/calendar';
import { EVERY_EVENT, filterEvents } from '../lib/eventSearch';
import type { EventSummary } from '../lib/events';
import { eventHref } from '../lib/pages';
import type { Translations } from '../translations';
import type { Bookmarks } from './useBookmarks';

interface BookmarksDialogProps {
  t: Translations;
  locale: string;
  offsetMinutes: number;
  bookmarks: Bookmarks;
  /** Every published event; null while they load. */
  events: EventSummary[] | null;
  failure: unknown;
  onOpen: (id: string) => void;
  onClose: () => void;
}

/** The reader's bookmarks, with a file to keep them or to take them to another browser. */
export function BookmarksDialog({ t, locale, offsetMinutes, bookmarks, events, failure, onOpen, onClose }: BookmarksDialogProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [words, setWords] = useState('');
  const [clearing, setClearing] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean }>({ text: '', error: false });
  const { ids, change } = bookmarks;

  const { found, missing } = useMemo(() => {
    const chosen = events?.filter(({ id }) => ids.includes(id)) ?? [];
    return {
      found: filterEvents(chosen, { ...EVERY_EVENT, q: words }, Date.now(), offsetMinutes),
      missing: events ? ids.filter((id) => !chosen.some((event) => event.id === id)) : [],
    };
  }, [events, ids, words, offsetMinutes]);

  const changeWith = (update: (ids: string[]) => string[], text: string) => {
    setMessage(change(update) ? { text, error: false } : { text: t.bookmarksSaveError, error: true });
  };
  const importFile = async (file: File) => {
    try {
      const imported = readBookmarks(await file.text());
      if (imported) changeWith((current) => withoutLegacyIds([...current, ...imported], events ?? []), t.bookmarksImported);
      else setMessage({ text: t.invalidBookmarksCsv, error: true });
    } catch (error: unknown) {
      console.error('Unable to read the bookmarks file', error);
      setMessage({ text: t.bookmarksImportError, error: true });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };
  const exportFile = () => {
    downloadBlob(new Blob([writeBookmarks(ids)], { type: 'text/csv;charset=utf-8' }), `${t.productName} Bookmarks - ${new Date().toISOString().replace(/[:.]/g, '-')}.csv`);
    setMessage({ text: t.bookmarksExported, error: false });
  };

  return (
    <Dialog t={t} id="bookmarks-dialog" title={t.bookmarks} icon={<BookmarkIcon />} onClose={onClose} footer={(
      <>
        <div className={message.error ? 'settings-message error-note' : 'settings-message success-note'}
          role={message.error ? 'alert' : 'status'} aria-live="polite">{message.text}</div>
        {/* Opened by the Import button below, as in Settings. */}
        <input ref={fileInputRef} className="sr-only" type="file" tabIndex={-1} aria-label={t.import} accept="text/csv,.csv"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void importFile(file);
          }} />
        <button className="button button-secondary" type="button" disabled={ids.length === 0} onClick={() => setClearing(true)}>{t.clearAll}</button>
        <button className="button button-secondary" type="button" onClick={() => fileInputRef.current?.click()}>{t.import}</button>
        <button className="button button-primary" type="button" disabled={ids.length === 0} onClick={exportFile}>{t.export}</button>
      </>
    )}>
      <p className="bookmarks-note">{t.bookmarksBackupNotice}</p>
      {failure !== null && <p className="error-note" role="alert">{errorText(failure, t)}</p>}
      {!events && failure === null && <p className="loading-note" role="status">{t.loading}</p>}
      {missing.length > 0 && (
        <div className="bookmarks-missing" role="status">
          <p>{formatTranslation(t.missingBookmarks, { count: missing.length })}</p>
          <button className="button button-secondary" type="button"
            onClick={() => changeWith((current) => current.filter((id) => !missing.includes(id)), t.missingBookmarksRemoved)}>{t.removeMissingBookmarks}</button>
        </div>
      )}
      {events && ids.length === 0 && <p className="empty-note">{t.noBookmarks}</p>}
      {events && ids.length > missing.length && (
        <>
          <SearchField label={t.searchBookmarks} words={words} onWords={setWords} onSearch={() => undefined} />
          {found.length === 0 && <p className="empty-note" role="status">{t.noMatchingBookmarks}</p>}
          <ul className="dialog-list">
            {found.map((event) => (
              <li key={event.id}>
                <NavLink href={eventHref(event.id)} onNavigate={() => onOpen(event.id)}>{event.name}</NavLink>
                <p><time dateTime={event.start}>{formatAt(Date.parse(event.start), locale, offsetMinutes, { dateStyle: 'medium', timeStyle: 'short' })}</time>{` · ${event.type} · ${event.galaxy}`}</p>
              </li>
            ))}
          </ul>
        </>
      )}
      {clearing && (
        <ConfirmDialog title={t.clearBookmarks} text={t.clearBookmarksText} confirmLabel={t.clearAll} cancelLabel={t.cancel}
          onCancel={() => setClearing(false)} onConfirm={() => { setClearing(false); changeWith(() => [], t.bookmarksCleared); }} />
      )}
    </Dialog>
  );
}
