import { useEffect, useState } from 'react';
import { formatTimestamp } from '@agt/core/lib/datetime';
import { errorText } from '@agt/core/lib/errors';
import { NavLink } from '@agt/core/ui/NavLink';
import { TitleBar } from '@agt/core/ui/TitleBar';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { listNotes } from '../lib/noteApi';
import type { NoteListItem, NotePage } from '../lib/notes';
import { noteHref } from '../lib/pages';
import type { Translations } from '../translations';

interface NoteListProps {
  t: Translations;
  locale: string;
  offsetMinutes: number;
  onOpen: (id: string) => void;
}

/** The front page: every note, newest first, a page at a time. */
export function NoteList({ t, locale, offsetMinutes, onOpen }: NoteListProps) {
  const [notes, setNotes] = useState<NoteListItem[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const notices = usePageNotices();

  useEffect(() => {
    const controller = new AbortController();
    listNotes(null, controller.signal)
      .then((page) => { setNotes(page.items); setCursor(page.nextCursor); })
      .catch((error: unknown) => { if (!controller.signal.aborted) setFailure(error); });
    return () => controller.abort();
  }, []);

  async function loadMore() {
    setLoading(true);
    notices.clear();
    try {
      const page: NotePage = await listNotes(cursor);
      setNotes((shown) => [...(shown ?? []), ...page.items]);
      setCursor(page.nextCursor);
    } catch (error) {
      notices.show('error', errorText(error, t));
    } finally {
      setLoading(false);
    }
  }

  return (
    <section aria-labelledby="notes-title">
      <TitleBar id="notes-title" title={t.notes} />
      {failure !== null && <p className="error-note" role="alert">{errorText(failure, t)}</p>}
      {!notes && failure === null && <p className="loading-note" role="status">{t.loading}</p>}
      {notes?.length === 0 && <p>{t.noNotes}</p>}
      {notes && notes.length > 0 && (
        <ul className="note-list">
          {notes.map((note) => (
            <li key={note.id}>
              <NavLink href={noteHref(note.id)} onNavigate={() => onOpen(note.id)}>{note.title}</NavLink>
              <p>{note.author.name} · <time dateTime={note.createdAt}>{formatTimestamp(note.createdAt, locale, offsetMinutes)}</time></p>
            </li>
          ))}
        </ul>
      )}
      {cursor && <button type="button" className="button button-secondary note-more" disabled={loading} onClick={() => void loadMore()}>{t.loadMore}</button>}
    </section>
  );
}
