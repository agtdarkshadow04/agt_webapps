import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError } from '@agt/core/lib/client';
import { errorText, fieldErrorText } from '@agt/core/lib/errors';
import type { FieldError } from '@agt/core/lib/errors';
import { formatTranslation } from '@agt/core/lib/translations';
import { ConfirmDialog, Dialog } from '@agt/core/ui/Dialog';
import { PenIcon, TagIcon, TrashIcon } from '@agt/core/ui/Icons';
import { QuietButton } from '@agt/core/ui/QuietButton';
import { TextField } from '@agt/core/ui/TextField';
import { deleteTag, saveTag } from '../lib/tagApi';
import { TAG_LIMITS, colorOfName, tagErrors } from '../lib/tags';
import type { Tag, TagInput } from '../lib/tags';
import type { Translations } from '../translations';
import { TagChip } from './TagChip';

interface TagsDialogProps {
  t: Translations;
  tags: Tag[];
  /** After each change: loads the tags again. */
  onChanged: () => Promise<unknown>;
  onClose: () => void;
}

/** The list of tags, for Moderators: a form that creates one or changes the chosen one, and every tag below it. */
export function TagsDialog({ t, tags, onChanged, onClose }: TagsDialogProps) {
  /** The tag being changed, or null for a new one. */
  const [editing, setEditing] = useState<Tag | null>(null);
  const [name, setName] = useState('');
  /** Null until a colour is chosen: then it is the one that goes with the name. */
  const [color, setColor] = useState<string | null>(null);
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [message, setMessage] = useState({ text: '', error: false });
  const [deleting, setDeleting] = useState<Tag | null>(null);
  const [busy, setBusy] = useState(false);
  const nameField = useRef<HTMLInputElement>(null);

  const input: TagInput = { name, color: color ?? colorOfName(name.trim()) };
  const edit = (tag: Tag | null) => {
    setEditing(tag);
    setName(tag?.name ?? '');
    setColor(tag?.color ?? null);
    setErrors([]);
    nameField.current?.focus();
  };
  const errorOf = (field: keyof TagInput, label: string) => {
    const error = errors.find((candidate) => candidate.field === field);
    return error && fieldErrorText(error, label, t);
  };

  async function run(work: () => Promise<unknown>, done: string) {
    setBusy(true);
    setMessage({ text: '', error: false });
    try {
      await work();
      edit(null);
      await onChanged();
      setMessage({ text: done, error: false });
    } catch (error) {
      if (error instanceof ApiError && error.fields?.length) setErrors(error.fields);
      else setMessage({ text: errorText(error, t), error: true });
    } finally {
      setBusy(false);
    }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    const problems = tagErrors(input);
    setErrors(problems);
    if (problems.length === 0 && !busy) void run(() => saveTag(editing, input), editing ? t.tagSaved : t.tagCreated);
  }

  return (
    <Dialog t={t} id="tags-dialog" title={t.manageTags} icon={<TagIcon />} size="small" onClose={onClose}>
      <form className="tag-form" noValidate onSubmit={save}>
        <TextField ref={nameField} label={t.tagName} value={name} maxLength={TAG_LIMITS.name} required error={errorOf('name', t.tagName)}
          onChange={(event) => setName(event.target.value)} />
        <TextField type="color" label={t.tagColor} value={input.color} error={errorOf('color', t.tagColor)} onChange={(event) => setColor(event.target.value)} />
        <div className="form-actions">
          {editing && <button type="button" className="button button-secondary" onClick={() => edit(null)}>{t.cancel}</button>}
          <button type="submit" className="button button-primary" disabled={busy}>{editing ? t.saveTag : t.createTag}</button>
        </div>
      </form>
      <p className={message.error ? 'error-note' : 'success-note'} role={message.error ? 'alert' : 'status'}>{message.text}</p>
      {tags.length === 0 ? <p>{t.noTags}</p> : (
        <ul className="tag-rows" aria-label={t.tags}>
          {tags.map((tag) => (
            <li key={tag.id}>
              <TagChip tag={tag} />
              <span>
                <QuietButton icon={<PenIcon />} label={formatTranslation(t.editTag, { name: tag.name })} aria-pressed={editing?.id === tag.id} onClick={() => edit(tag)} />
                <QuietButton danger icon={<TrashIcon />} label={formatTranslation(t.deleteTag, { name: tag.name })} disabled={busy} onClick={() => setDeleting(tag)} />
              </span>
            </li>
          ))}
        </ul>
      )}
      {deleting && (
        <ConfirmDialog title={formatTranslation(t.deleteTag, { name: deleting.name })} text={formatTranslation(t.confirmDeleteTag, { name: deleting.name })}
          confirmLabel={formatTranslation(t.deleteTag, { name: deleting.name })} cancelLabel={t.cancel} onCancel={() => setDeleting(null)}
          onConfirm={() => { setDeleting(null); void run(() => deleteTag(deleting), t.tagDeleted); }} />
      )}
    </Dialog>
  );
}
