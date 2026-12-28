import { useEffect, useState } from 'react';
import { ApiError } from '@agt/core/lib/client';
import { formatTimestamp } from '@agt/core/lib/datetime';
import { errorText } from '@agt/core/lib/errors';
import { formatTranslation } from '@agt/core/lib/translations';
import { ConfirmDialog } from '@agt/core/ui/Dialog';
import { PenIcon, TrashIcon } from '@agt/core/ui/Icons';
import { QuietButton, QuietLink } from '@agt/core/ui/QuietButton';
import { Reader } from '@agt/core/ui/Reader';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { deleteNote, getNote } from '../lib/noteApi';
import type { Note } from '../lib/notes';
import { viewHref } from '../lib/pages';
import type { Translations } from '../translations';
import { MissingNote } from './MissingNote';

interface NotePageProps {
  t: Translations;
  locale: string;
  offsetMinutes: number;
  id: string;
  /** The reader is an Editor. */
  editor: boolean;
  pinned: boolean;
  onPin: (pinned: boolean) => void;
  onEdit: () => void;
  onDeleted: () => void;
  onHome: () => void;
}

/** One note, on the core's reading page. */
export function NotePage({ t, locale, offsetMinutes, id, editor, pinned, onPin, onEdit, onDeleted, onHome }: NotePageProps) {
  const [note, setNote] = useState<Note | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [asking, setAsking] = useState(false);
  const notices = usePageNotices();

  useEffect(() => {
    const controller = new AbortController();
    getNote(id, controller.signal).then(setNote)
      .catch((error: unknown) => { if (!controller.signal.aborted) setFailure(error); });
    return () => controller.abort();
  }, [id]);

  async function remove() {
    setAsking(false);
    try {
      await deleteNote(note!);
      onDeleted();
    } catch (error) {
      notices.show('error', errorText(error, t));
    }
  }

  if (failure instanceof ApiError && failure.status === 404) return <MissingNote t={t} onHome={onHome} />;
  if (failure !== null) return <p className="error-note" role="alert">{errorText(failure, t)}</p>;
  if (!note) return <p className="loading-note" role="status">{t.loading}</p>;

  const time = (value: string) => <time dateTime={value}>{formatTimestamp(value, locale, offsetMinutes)}</time>;
  return (
    <>
      <Reader t={t} id="note-title" title={note.title} text={note.body} pinned={pinned} onPin={onPin}
        facts={[
          { label: t.author, value: note.author.name },
          { label: t.written, value: time(note.createdAt) },
          ...(note.version > 1 ? [{ label: t.updated, value: time(note.updatedAt) }] : []),
        ]}
        actions={editor && (
          <>
            <QuietLink icon={<PenIcon />} label={t.editNote} href={viewHref({ kind: 'write', id })} onNavigate={onEdit} />
            <QuietButton icon={<TrashIcon />} label={t.deleteNote} danger onClick={() => setAsking(true)} />
          </>
        )} />
      {asking && (
        <ConfirmDialog title={t.deleteNote} text={formatTranslation(t.confirmDeleteNote, { title: note.title })} confirmLabel={t.deleteNote}
          cancelLabel={t.cancel} onConfirm={() => void remove()} onCancel={() => setAsking(false)} />
      )}
    </>
  );
}
