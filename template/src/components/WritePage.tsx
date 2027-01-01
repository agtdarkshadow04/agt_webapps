import { useEffect, useState } from 'react';
import { ApiError } from '@agt/core/lib/client';
import { errorText, fieldErrorText } from '@agt/core/lib/errors';
import type { FieldError } from '@agt/core/lib/errors';
import { TextField } from '@agt/core/ui/TextField';
import { TitleBar } from '@agt/core/ui/TitleBar';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { useUnsavedWork } from '@agt/core/ui/useUnsavedWork';
import { MarkdownEditor } from '@agt/markdown-editor/ui/MarkdownEditor';
import { getNote, saveNote } from '../lib/noteApi';
import { NOTE_LIMITS, noteErrors } from '../lib/notes';
import type { Note, NoteInput } from '../lib/notes';
import type { Translations } from '../translations';
import { MissingNote } from './MissingNote';

interface WritePageProps {
  t: Translations;
  locale: string;
  /** The note to edit, or null for a new one. */
  id: string | null;
  maxImageBytes: number;
  pinned: boolean;
  onPin: (pinned: boolean) => void;
  /** After the first save of a new note. */
  onCreated: (id: string) => void;
  /** Close, with the note as last saved, or null if it never was. */
  onClose: (note: Note | null) => void;
  onHome: () => void;
}

/** Writing a note: its title in the title bar, and the suite's Markdown editor for its text. */
export function WritePage({ t, locale, id, maxImageBytes, pinned, onPin, onCreated, onClose, onHome }: WritePageProps) {
  /** The note as last saved. Its version tells the server what this page changes. */
  const [note, setNote] = useState<Note | null>(null);
  const [form, setForm] = useState<NoteInput>({ title: '', body: '' });
  const [loading, setLoading] = useState(id !== null);
  const [failure, setFailure] = useState<unknown>(null);
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [saving, setSaving] = useState(false);
  const notices = usePageNotices();

  useEffect(() => {
    if (id === null) return undefined;
    const controller = new AbortController();
    getNote(id, controller.signal)
      .then((loaded) => { setNote(loaded); setForm({ title: loaded.title, body: loaded.body }); setLoading(false); })
      .catch((error: unknown) => { if (!controller.signal.aborted) setFailure(error); });
    return () => controller.abort();
    // Only once: after the first save of a new note, the page goes on with what it has.
  }, []);

  // The server trims the title.
  const dirty = form.title.trim() !== (note?.title ?? '') || form.body !== (note?.body ?? '');
  const unsaved = useUnsavedWork({ t, dirty });

  const labels: Record<string, string> = { title: t.fieldTitle, body: t.fieldBody };
  const errorOf = (field: keyof NoteInput) => {
    const error = errors.find((candidate) => candidate.field === field);
    return error && fieldErrorText(error, labels[field], t);
  };

  async function save() {
    if (saving) return;
    notices.clear();
    const problems = noteErrors(form);
    setErrors(problems);
    if (problems.length > 0) return;
    setSaving(true);
    try {
      // What is typed while this runs stays in the form, unsaved.
      const saved = await saveNote(note, form);
      setNote(saved);
      if (!note) onCreated(saved.id);
      notices.show('success', t.noteSaved);
    } catch (error) {
      if (error instanceof ApiError && error.fields?.length) setErrors(error.fields);
      else notices.show('error', errorText(error, t));
    } finally {
      setSaving(false);
    }
  }

  if (failure instanceof ApiError && failure.status === 404) return <MissingNote t={t} onHome={onHome} />;
  if (failure !== null) return <p className="error-note" role="alert">{errorText(failure, t)}</p>;
  if (loading) return <p className="loading-note" role="status">{t.loading}</p>;

  return (
    <section aria-labelledby="write-title">
      <TitleBar id="write-title" title={note ? t.editNote : t.newNote} onSubmit={() => void save()}
        fields={(
          <TextField label={t.fieldTitle} value={form.title} maxLength={NOTE_LIMITS.title} required error={errorOf('title')}
            onChange={(event) => setForm({ ...form, title: event.target.value })} />
        )} />
      <MarkdownEditor t={t} locale={locale} text={form.body} onChange={(body) => setForm((now) => ({ ...now, body }))} onSave={() => void save()}
        onClose={() => onClose(note)} error={errorOf('body')} maxLength={NOTE_LIMITS.body} maxImageBytes={maxImageBytes}
        pinned={pinned} onPin={onPin} />
      {unsaved.dialog}
    </section>
  );
}
