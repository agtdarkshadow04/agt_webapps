import { useEffect, useId, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError } from '@agt/core/lib/client';
import { errorText } from '@agt/core/lib/errors';
import type { MemberSession } from '@agt/core/lib/members';
import { formatTranslation } from '@agt/core/lib/translations';
import { IMAGE_ALT_MAX } from '@agt/core/lib/uploads';
import { lengthOf } from '@agt/core/lib/validation';
import { FormField } from '@agt/core/ui/FormField';
import { TrashIcon } from '@agt/core/ui/Icons';
import { ImageDialog } from '@agt/core/ui/ImageDialog';
import { QuietButton } from '@agt/core/ui/QuietButton';
import { TextField } from '@agt/core/ui/TextField';
import { TitleBar } from '@agt/core/ui/TitleBar';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import type { PublicCategory } from '../lib/api';
import type { FieldError } from '../lib/errors';
import { decimalSeparator } from '../lib/numberInput';
import { isReviewer } from '../lib/questionAccess';
import { createQuestion, getQuestion, replaceQuestion, takeStep } from '../lib/questionApi';
import { emptyForm, formErrors, formOf, inputOf } from '../lib/questionForm';
import type { QuestionForm } from '../lib/questionForm';
import { QUESTION_LIMITS } from '../lib/questionRules';
import { QUESTION_TYPES } from '../lib/questionTypes';
import type { ManagedQuestionDetails } from '../lib/questions';
import { listCategories } from '../lib/quizApi';
import type { Translations } from '../translations';
import { QuestionChips, RejectionNote } from './QuestionActions';
import { QuestionContentFields } from './QuestionContentFields';
import { QuestionPreview } from './QuestionPreview';
import { noticeText, questionErrorText } from './questionTexts';

const GUIDELINES = ['time', 'credit', 'own', 'english', 'explain'] as const;

interface WriteQuestionPageProps {
  t: Translations;
  locale: string;
  member: MemberSession;
  /** Null for a new question. */
  id: string | null;
  maxImageBytes: number;
  /** A new question was saved and has its own address now. */
  onCreated: (id: string) => void;
  /** To the question's page, with what happened. */
  onDone: (id: string, done: string) => void;
  /** Something changed that the header counts. */
  onChanged: () => void;
}

/** The form of a question, with a live preview. */
export function WriteQuestionPage({ t, locale, member, id, maxImageBytes, onCreated, onDone, onChanged }: WriteQuestionPageProps) {
  const decimal = decimalSeparator(locale);
  const withCredit = isReviewer(member);
  const [question, setQuestion] = useState<ManagedQuestionDetails | null>(null);
  const [form, setForm] = useState<QuestionForm>(() => emptyForm(member.displayName));
  const [categories, setCategories] = useState<PublicCategory[] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [remarks, setRemarks] = useState<FieldError[]>([]);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const notices = usePageNotices();
  const typeName = useId();

  useEffect(() => {
    // The question that was just created is here already.
    if (question && question.id === id) return undefined;
    const controller = new AbortController();
    Promise.all([listCategories(controller.signal), id ? getQuestion(id, controller.signal) : null]).then(([found, existing]) => {
      setCategories(found);
      if (!existing) return;
      setQuestion(existing);
      setForm(formOf(existing, decimal));
    }).catch((error: unknown) => { if (!controller.signal.aborted) setFailure(error); });
    return () => controller.abort();
  }, [id]);

  const locked = busy || (question !== null && !question.actions.includes('edit'));
  const canSubmit = !question || question.status === 'draft' || question.status === 'rejected';
  const change = (next: Partial<QuestionForm>) => setForm((now) => ({ ...now, ...next }));

  /** Shows the errors at their fields, with the first field in view. */
  const showErrors = (found: FieldError[]) => {
    setErrors(found);
    if (found.length === 0) return;
    notices.show('error', t.checkHighlightedFields);
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.write-page [aria-invalid="true"], .write-page .field-error')?.scrollIntoView({ block: 'center' }));
  };

  async function save(submitting: boolean) {
    notices.clear();
    if (locked) return;
    const found = formErrors(form, decimal, withCredit);
    showErrors(found);
    if (found.length > 0) return;
    setBusy(true);
    try {
      const input = inputOf(form, decimal, withCredit);
      const saved = question ? await replaceQuestion(question, input) : await createQuestion(input);
      // Before the next step: should that fail, the question is saved all the same.
      setQuestion(saved.question);
      setRemarks(saved.notices);
      onChanged();
      if (submitting) {
        await takeStep(saved.question, 'submit');
        onChanged();
        onDone(saved.question.id, t.questionSubmitted);
        return;
      }
      if (!question) onCreated(saved.question.id);
      notices.show('success', saved.question.status === 'draft' ? t.draftSaved : t.changesSaved);
    } catch (error) {
      const fields = error instanceof ApiError ? (error.fields ?? []) as FieldError[] : [];
      if (fields.length > 0) showErrors(fields);
      else notices.show('error', errorText(error, t));
    } finally {
      setBusy(false);
    }
  }

  if (failure !== null) return <p className="error-note" role="alert">{errorText(failure, t)}</p>;
  if (!categories || (id && !question)) return <p className="loading-note" role="status">{t.loading}</p>;

  const errorOf = (field: string) => {
    const error = errors.find((found) => found.field === field);
    return error && questionErrorText(t, error);
  };
  const shown = inputOf(form, decimal, false);
  const credit = question ? question.authorCredit : member.displayName;
  const counter = formatTranslation(t.explanationCount, { count: lengthOf(form.explanation), max: QUESTION_LIMITS.explanation.max });

  return (
    <section className="write-page" aria-labelledby="write-title">
      <TitleBar id="write-title" title={question ? t.editQuestion : t.newQuestion} chips={question && <QuestionChips t={t} question={question} />} />
      {question && !question.actions.includes('edit') && <p className="admin-notice">{t.questionReadOnly}</p>}
      {question?.status === 'approved' && question.actions.includes('edit') && <p className="admin-notice">{t.approvedNotice}</p>}
      {question && <RejectionNote t={t} question={question} />}
      <div className="question-remarks" role="status">
        {remarks.length > 0 && <ul className="admin-notice">{remarks.map((remark) => <li key={remark.code}>{noticeText(t, remark)}</li>)}</ul>}
      </div>
      <div className="question-columns">
        <form className="form-stack" noValidate onSubmit={(event: FormEvent) => { event.preventDefault(); void save(false); }}>
          <FormField label={t['input.categoryId']} error={errorOf('categoryId')}>
            {(control) => (
              <select {...control} required disabled={locked} value={form.categoryId} onChange={(event) => change({ categoryId: event.target.value })}>
                <option value="">{t.chooseCategory}</option>
                {categories.map(({ id: value, name }) => <option key={value} value={value}>{name}</option>)}
              </select>
            )}
          </FormField>
          <fieldset className="choice-group" disabled={locked}>
            <legend>{t['input.type']}</legend>
            {QUESTION_TYPES.map((type) => (
              <label key={type}>
                <input type="radio" name={typeName} checked={form.type === type} onChange={() => { setErrors([]); change({ type }); }} />
                {t[`type.${type}`]}
              </label>
            ))}
          </fieldset>
          <FormField label={t['input.prompt']} error={errorOf('prompt')} help={form.type === 'fill_blank' ? t.blankHelp : t.promptHelp}>
            {(control) => (
              <textarea {...control} rows={3} lang="en" required disabled={locked} maxLength={QUESTION_LIMITS.prompt.max} value={form.prompt}
                onChange={(event) => change({ prompt: event.target.value })} />
            )}
          </FormField>
          <QuestionContentFields t={t} locale={locale} form={form} disabled={locked} errorOf={errorOf} onChange={change} />
          <div className="question-image-field">
            {form.image && (
              <>
                <img src={form.image.url} alt="" />
                <TextField label={t.imageAlt} help={t.questionImageAltHelp} error={errorOf('imageAlt')} lang="en" required disabled={locked} maxLength={IMAGE_ALT_MAX}
                  value={form.imageAlt} onChange={(event) => change({ imageAlt: event.target.value })} />
              </>
            )}
            <div className="question-image-buttons">
              <button type="button" className="button button-secondary" disabled={locked} onClick={() => setAdding(true)}>{t.uploadImage}</button>
              {form.image && <QuietButton icon={<TrashIcon />} label={t.removeImage} disabled={locked} onClick={() => change({ image: null, imageAlt: '' })} />}
            </div>
            <p className="field-help">{t.imageRanked}</p>
            {errorOf('imageId') && <p className="field-error" role="alert">{errorOf('imageId')}</p>}
          </div>
          <FormField label={t['input.explanation']} error={errorOf('explanation')} help={`${t.explanationHelp} ${counter}`}>
            {(control) => (
              <textarea {...control} rows={5} lang="en" disabled={locked} value={form.explanation} onChange={(event) => change({ explanation: event.target.value })} />
            )}
          </FormField>
          <TextField label={t['input.sourceUrl']} help={t.sourceUrlHelp} error={errorOf('sourceUrl')} type="url" autoComplete="off" disabled={locked} maxLength={QUESTION_LIMITS.sourceUrl.max}
            value={form.sourceUrl} onChange={(event) => change({ sourceUrl: event.target.value })} />
          {withCredit ? (
            <TextField label={t['input.authorCredit']} help={t.creditHelp} error={errorOf('authorCredit')} autoComplete="off" disabled={locked} maxLength={QUESTION_LIMITS.authorCredit.max}
              value={form.authorCredit} onChange={(event) => change({ authorCredit: event.target.value })} />
          ) : <p>{formatTranslation(t.creditFixed, { name: credit ?? t.allianceArchive })}</p>}
          <div className="form-actions">
            {canSubmit && <button type="button" className="button button-primary" disabled={locked} onClick={() => void save(true)}>{t.saveSubmit}</button>}
            <button type="submit" className={`button ${canSubmit ? 'button-secondary' : 'button-primary'}`} disabled={locked}>{t.editorSave}</button>
          </div>
        </form>
        <aside className="question-aside">
          <section className="quiz-panel" aria-labelledby="question-preview">
            <h2 id="question-preview">{t.editorPreview}</h2>
            <p>{form.prompt.trim() ? t.previewText : t.previewEmpty}</p>
            {form.prompt.trim() && <QuestionPreview t={t} locale={locale} question={shown} imageUrl={form.image?.url ?? null} />}
          </section>
          <section aria-labelledby="question-guidelines">
            <h2 id="question-guidelines">{t.guidelines}</h2>
            <ul>{GUIDELINES.map((name) => <li key={name}>{t[`guideline.${name}`]}</li>)}</ul>
          </section>
        </aside>
      </div>
      {adding && (
        <ImageDialog t={t} locale={locale} title={t.uploadImage} confirmLabel={t.uploadImage} maxBytes={maxImageBytes} initialAlt={form.imageAlt} onCancel={() => setAdding(false)}
          onDone={(image, imageAlt) => { setAdding(false); change({ image, imageAlt }); }} />
      )}
    </section>
  );
}
