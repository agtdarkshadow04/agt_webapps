import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError } from '@agt/core/lib/client';
import { errorText, fieldErrorText } from '@agt/core/lib/errors';
import { formatTranslation } from '@agt/core/lib/translations';
import { Chip } from '@agt/core/ui/Chip';
import { ConfirmDialog, Dialog } from '@agt/core/ui/Dialog';
import { FormField } from '@agt/core/ui/FormField';
import { PenIcon, PinIcon, SendIcon, SlidersIcon, TrashIcon } from '@agt/core/ui/Icons';
import { ImageDialog } from '@agt/core/ui/ImageDialog';
import { QuietButton } from '@agt/core/ui/QuietButton';
import { TextField } from '@agt/core/ui/TextField';
import { CATEGORY_LIMITS, DEFAULT_PRIORITY, checkCategory, questionsIn } from '../lib/categories';
import type { CategoryInput, ManagedCategory } from '../lib/categories';
import { deleteCategory, featureCategory, listManagedCategories, moveQuestions, saveCategory } from '../lib/categoryApi';
import type { FieldError } from '../lib/errors';
import { formatNumber } from '../lib/format';
import { QUESTION_STATUSES } from '../lib/questionRules';
import type { Translations } from '../translations';
import { ImageField } from './ImageField';
import type { FormImage } from './ImageField';

interface ManageCategoriesProps {
  t: Translations;
  locale: string;
  maxImageBytes: number;
  /** After each change, for the page behind the dialog. */
  onChanged: () => void;
  onClose: () => void;
}

type Open = { kind: 'form'; category: ManagedCategory | null } | { kind: 'move' | 'delete'; category: ManagedCategory };

/** Every category for the Moderators, with what they can do with it. */
export function ManageCategories({ t, locale, maxImageBytes, onChanged, onClose }: ManageCategoriesProps) {
  const [categories, setCategories] = useState<ManagedCategory[] | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const [message, setMessage] = useState({ text: '', error: false });
  const [busy, setBusy] = useState(false);
  const fail = (error: unknown) => setMessage({ text: errorText(error, t), error: true });

  useEffect(() => {
    const controller = new AbortController();
    listManagedCategories(controller.signal).then(setCategories).catch((error: unknown) => { if (!controller.signal.aborted) fail(error); });
    return () => controller.abort();
  }, []);

  /** Shows the categories as they are now. */
  async function refresh() {
    onChanged();
    setCategories(await listManagedCategories());
  }
  async function done(text: string) {
    setOpen(null);
    setMessage({ text, error: false });
    await refresh().catch(fail);
  }
  async function run(work: () => Promise<unknown>, text: string) {
    setOpen(null);
    setBusy(true);
    setMessage({ text: '', error: false });
    try {
      await work();
      await done(text);
    } catch (error) {
      fail(error);
      // Another Moderator was faster: what is shown is old.
      if (error instanceof ApiError && error.status === 409) await refresh().catch(fail);
    } finally {
      setBusy(false);
    }
  }

  const named = (text: string, { name }: ManagedCategory) => formatTranslation(text, { name });
  const feature = (category: ManagedCategory) => void run(
    () => featureCategory(category.featured ? null : category.id),
    category.featured ? t.categoryUnfeatured : named(t.categoryFeatured, category) + (category.questions.approved ? '' : ` ${t.featuredEmpty}`),
  );
  const remove = (category: ManagedCategory) => {
    const count = questionsIn(category);
    if (count > 0) setMessage({ text: formatTranslation(t['error.category_not_empty'], { count: formatNumber(count, locale) }), error: true });
    else setOpen({ kind: 'delete', category });
  };

  return (
    <Dialog t={t} id="manage-categories" title={t.manageCategories} icon={<SlidersIcon />} onClose={onClose}>
      <p>{t.manageCategoriesText}</p>
      <div className="form-actions">
        <button type="button" className="button button-primary" onClick={() => setOpen({ kind: 'form', category: null })}>{t.newCategory}</button>
      </div>
      <p className={message.error ? 'error-note' : 'success-note'} role={message.error ? 'alert' : 'status'}>{message.text}</p>
      {!categories && !message.error && <p className="loading-note" role="status">{t.loading}</p>}
      {categories?.length === 0 && <p>{t.noCategories}</p>}
      {categories && categories.length > 0 && (
        <ul className="category-rows">
          {categories.map((category) => (
            <li key={category.id}>
              <div>
                <p><strong lang="en">{category.name}</strong>{category.featured && <> <Chip tone="success">{t.featuredOnHome}</Chip></>}</p>
                <p className="field-help">{formatTranslation(t.categoryMeta, { code: category.shortName, priority: category.priority })}</p>
                <p className="field-help">
                  {QUESTION_STATUSES.filter((status) => category.questions[status] > 0)
                    .map((status) => `${t[`status.${status}`]}: ${formatNumber(category.questions[status], locale)}`).join(' · ') || t.noQuestionsYet}
                </p>
              </div>
              <span>
                <QuietButton icon={<PenIcon />} label={named(t.editCategory, category)} disabled={busy} onClick={() => setOpen({ kind: 'form', category })} />
                <QuietButton icon={<PinIcon />} label={named(t.featureCategory, category)} disabled={busy} aria-pressed={category.featured} onClick={() => feature(category)} />
                <QuietButton icon={<SendIcon />} label={named(t.moveQuestions, category)} disabled={busy || questionsIn(category) === 0 || categories.length < 2}
                  onClick={() => setOpen({ kind: 'move', category })} />
                <QuietButton danger icon={<TrashIcon />} label={named(t.deleteCategory, category)} disabled={busy} onClick={() => remove(category)} />
              </span>
            </li>
          ))}
        </ul>
      )}
      {open?.kind === 'form' && (
        <CategoryForm t={t} locale={locale} category={open.category} maxImageBytes={maxImageBytes} onClose={() => setOpen(null)}
          onSaved={() => void done(open.category ? t.categorySaved : t.categoryCreated)} />
      )}
      {open?.kind === 'move' && (
        <MoveDialog t={t} locale={locale} category={open.category} others={categories!.filter(({ id }) => id !== open.category.id)} onClose={() => setOpen(null)}
          onMoved={(text) => void done(text)} />
      )}
      {open?.kind === 'delete' && (
        <ConfirmDialog title={named(t.deleteCategory, open.category)} text={t.deleteCategoryText} confirmLabel={named(t.deleteCategory, open.category)}
          cancelLabel={t.cancel} onCancel={() => setOpen(null)} onConfirm={() => void run(() => deleteCategory(open.category), t.categoryDeleted)} />
      )}
    </Dialog>
  );
}

interface CategoryFormProps {
  t: Translations;
  locale: string;
  /** Null for a new one. */
  category: ManagedCategory | null;
  maxImageBytes: number;
  onSaved: () => void;
  onClose: () => void;
}

function CategoryForm({ t, locale, category, maxImageBytes, onSaved, onClose }: CategoryFormProps) {
  const [fields, setFields] = useState({
    shortName: category?.shortName ?? '', name: category?.name ?? '', description: category?.description ?? '', priority: String(category?.priority ?? DEFAULT_PRIORITY),
  });
  const [cover, setCover] = useState<FormImage | null>(category?.coverImageId && category.coverUrl ? { id: category.coverImageId, url: category.coverUrl } : null);
  const [coverAlt, setCoverAlt] = useState(category?.coverAlt ?? '');
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const first = useRef<HTMLInputElement>(null);

  const errorOf = (field: keyof CategoryInput, label: string) => {
    const error = errors.find((found) => found.field === field);
    return error && fieldErrorText(error, label, t);
  };
  const control = (field: keyof typeof fields) => ({
    label: t[`category.${field}`], value: fields[field], error: errorOf(field, t[`category.${field}`]), required: true, disabled: busy, autoComplete: 'off',
    onChange: (event: { target: { value: string } }) => setFields((now) => ({ ...now, [field]: event.target.value })),
  });
  const newAddress = category !== null && fields.shortName.trim() !== category.shortName;

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const { category: input, errors: found } = checkCategory({
      ...fields, priority: fields.priority.trim() ? Number(fields.priority) : Number.NaN, coverImageId: cover?.id ?? null, coverAlt,
    });
    setErrors(found);
    setFailure('');
    if (found.length > 0) return;
    setBusy(true);
    try {
      await saveCategory(category, input);
      onSaved();
    } catch (error) {
      if (error instanceof ApiError && error.fields?.length) setErrors(error.fields as FieldError[]);
      else setFailure(errorText(error, t));
      setBusy(false);
    }
  }

  return (
    <Dialog t={t} id="category-form" title={category ? formatTranslation(t.editCategory, { name: category.name }) : t.newCategory} size="medium" busy={busy}
      initialFocus={first} onClose={onClose}>
      <form className="form-stack" noValidate onSubmit={(event) => void save(event)}>
        {failure && <p className="error-note" role="alert">{failure}</p>}
        <TextField ref={first} {...control('name')} lang="en" maxLength={CATEGORY_LIMITS.name} />
        <div>
          <TextField {...control('shortName')} maxLength={CATEGORY_LIMITS.shortName} help={t.shortNameHelp} />
          <div role="status">{newAddress && <p className="admin-notice">{formatTranslation(t.shortNameWarning, { old: category.shortName })}</p>}</div>
        </div>
        <FormField label={t['category.description']} error={errorOf('description', t['category.description'])}>
          {(field) => (
            <textarea {...field} rows={3} lang="en" required disabled={busy} maxLength={CATEGORY_LIMITS.description} value={fields.description}
              onChange={control('description').onChange} />
          )}
        </FormField>
        <TextField {...control('priority')} type="number" min={CATEGORY_LIMITS.priority.min} max={CATEGORY_LIMITS.priority.max} help={t.priorityHelp} />
        <fieldset className="category-cover">
          <legend>{t.categoryCover}</legend>
          <ImageField t={t} image={cover} alt={coverAlt} altHelp={t.imageAltHelp} altError={errorOf('coverAlt', t.imageAlt)} error={errorOf('coverImageId', t.categoryCover)}
            disabled={busy} onChange={(image, alt) => { setCover(image); setCoverAlt(alt); }} onUpload={() => setUploading(true)} />
        </fieldset>
        <div className="form-actions">
          <button type="button" className="button button-secondary" disabled={busy} onClick={onClose}>{t.cancel}</button>
          <button type="submit" className="button button-primary" disabled={busy}>{t.editorSave}</button>
        </div>
      </form>
      {uploading && (
        <ImageDialog t={t} locale={locale} title={t.uploadImage} confirmLabel={t.uploadImage} maxBytes={maxImageBytes} initialAlt={coverAlt} onCancel={() => setUploading(false)}
          onDone={(image, alt) => { setUploading(false); setCover(image); setCoverAlt(alt); }} />
      )}
    </Dialog>
  );
}

interface MoveDialogProps {
  t: Translations;
  locale: string;
  category: ManagedCategory;
  others: ManagedCategory[];
  /** With what happened. */
  onMoved: (done: string) => void;
  onClose: () => void;
}

function MoveDialog({ t, locale, category, others, onMoved, onClose }: MoveDialogProps) {
  const [target, setTarget] = useState('');
  const [problem, setProblem] = useState('');
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const label = t['category.targetCategoryId'];
  const count = (value: number) => formatNumber(value, locale);

  async function move(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setFailure('');
    setProblem(target ? '' : fieldErrorText({ code: 'required', message: '' }, label, t));
    if (!target) return;
    setBusy(true);
    try {
      const { moved, sameText } = await moveQuestions(category, target);
      const { name } = others.find(({ id }) => id === target)!;
      onMoved(formatTranslation(t.questionsMoved, { count: count(moved), name }) + (sameText ? ` ${formatTranslation(t.questionsSameText, { count: count(sameText), name })}` : ''));
    } catch (error) {
      if (error instanceof ApiError && error.fields?.length) setProblem(fieldErrorText(error.fields[0], label, t));
      else setFailure(errorText(error, t));
      setBusy(false);
    }
  }

  const title = formatTranslation(t.moveQuestions, { name: category.name });
  return (
    <Dialog t={t} id="move-questions" title={title} size="small" busy={busy} onClose={onClose}>
      <form className="form-stack" noValidate onSubmit={(event) => void move(event)}>
        <p>{formatTranslation(t.moveQuestionsText, { count: count(questionsIn(category)) })}</p>
        {failure && <p className="error-note" role="alert">{failure}</p>}
        <FormField label={label} error={problem || undefined}>
          {(control) => (
            <select {...control} required disabled={busy} value={target} onChange={(event) => setTarget(event.target.value)}>
              <option value="">{t.chooseCategory}</option>
              {others.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          )}
        </FormField>
        <div className="form-actions">
          <button type="button" className="button button-secondary" disabled={busy} onClick={onClose}>{t.cancel}</button>
          <button type="submit" className="button button-primary" disabled={busy}>{title}</button>
        </div>
      </form>
    </Dialog>
  );
}
