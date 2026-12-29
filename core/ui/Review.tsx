/** What every app shows about writing that is reviewed: its history, the note sent back, a proposed change, and the question before a step. */
import { useState } from 'react';
import type { ReactNode } from 'react';
import { formatTimestamp } from '../lib/datetime';
import { fieldErrorText } from '../lib/errors';
import { formatTranslation } from '../lib/translations';
import type { CoreTranslations } from '../lib/translations';
import { ConfirmDialog } from './Dialog';
import { FormField } from './FormField';
import { TextDiff } from './TextDiff';

type HeadingLevel = 2 | 3 | 4;
const headingOf = (level: HeadingLevel) => `h${level}` as const;

export interface HistoryStep {
  id: string;
  /** What happened, in the reader's language. */
  label: string;
  actorName: string;
  note: string;
  createdAt: string;
}

interface HistoryProps {
  t: CoreTranslations;
  locale: string;
  offsetMinutes: number;
  /** The oldest first. */
  steps: HistoryStep[];
  headingLevel?: HeadingLevel;
}

export function History({ t, locale, offsetMinutes, steps, headingLevel = 2 }: HistoryProps) {
  if (steps.length === 0) return null;
  const Heading = headingOf(headingLevel);
  return (
    <section className="review-history">
      <Heading>{t.history}</Heading>
      <ol>
        {steps.map(({ id, label, actorName, note, createdAt }) => (
          <li key={id}>
            <p><strong>{label}</strong> · {actorName} · <time dateTime={createdAt}>{formatTimestamp(createdAt, locale, offsetMinutes)}</time></p>
            {note && <p className="review-note">{note}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The note that a reviewer sent back with someone's text. */
export function ReviewNote({ t, name, children }: { t: CoreTranslations; name: string; children: ReactNode }) {
  return <p className="review-note"><strong>{formatTranslation(t.noteFrom, { name })}</strong> {children}</p>;
}

export interface ChangedField { key: string; label: string; before: string; after: string }

/** A proposed change next to what is published: each changed field, line by line. */
export function ProposedChange({ t, fields, headingLevel = 3 }: { t: CoreTranslations; fields: ChangedField[]; headingLevel?: HeadingLevel }) {
  const Heading = headingOf(headingLevel);
  if (fields.length === 0) return <p className="field-help">{t.revisionNoChanges}</p>;
  return (
    <div className="proposed-change">
      <p className="field-help">{t.diffLegend}</p>
      {fields.map(({ key, label, before, after }) => (
        <section key={key}>
          <Heading>{label}</Heading>
          <TextDiff t={t} before={before} after={after} />
        </section>
      ))}
    </div>
  );
}

export type NoteRule = 'none' | 'optional' | 'required';

interface StepDialogProps {
  t: CoreTranslations;
  /** The step, which is also its button. */
  label: string;
  text: string;
  note: NoteRule;
  /** Instead of "Note to the author". */
  noteLabel?: string;
  maxNote: number;
  danger: boolean;
  /** What the server says about the note. */
  error?: string;
  onConfirm: (note: string) => void;
  onCancel: () => void;
}

/** The question before a step, with the note that the author gets. */
export function StepDialog({ t, label, text, note: rule, noteLabel, maxNote, danger, error, onConfirm, onCancel }: StepDialogProps) {
  const [note, setNote] = useState('');
  const [missing, setMissing] = useState(false);
  const confirm = () => {
    if (rule === 'required' && !note.trim()) setMissing(true);
    else onConfirm(note);
  };
  return (
    <ConfirmDialog title={label} text={text} confirmLabel={label} cancelLabel={t.cancel} tone={danger ? 'danger' : 'primary'} onConfirm={confirm} onCancel={onCancel}>
      {rule !== 'none' && (
        <FormField label={noteLabel ?? (rule === 'required' ? t.reviewNote : t.reviewNoteOptional)}
          error={missing ? fieldErrorText({ code: 'required', message: '' }, t.reviewNote, t) : error}>
          {(control) => (
            <textarea {...control} rows={4} value={note} maxLength={maxNote} onChange={(event) => { setNote(event.target.value); setMissing(false); }} />
          )}
        </FormField>
      )}
    </ConfirmDialog>
  );
}
