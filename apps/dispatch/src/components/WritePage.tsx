import { useCallback, useEffect, useRef, useState } from 'react';
import { MarkdownEditor } from '@agt/markdown-editor/ui/MarkdownEditor';
import type { MemberSession } from '@agt/core/lib/members';
import { roleAtLeast } from '../lib/api';
import { getCategories } from '../lib/articleApi';
import type { Category, ManagedArticle, RevisionContent } from '../lib/articles';
import { formatReleaseDate, utcToday } from '../lib/articles';
import { ApiError } from '@agt/core/lib/client';
import type { FieldError } from '@agt/core/lib/errors';
import { errorText, fieldErrorText } from '@agt/core/lib/errors';
import { ARTICLE_LIMITS, validateArticleInput } from '../lib/validation';
import type { ArticleFields } from '../lib/writingApi';
import { createArticle, decideRevision, getCivilizations, getManagedArticle, saveRevision, transitionArticle, updateArticle } from '../lib/writingApi';
import type { Translations } from '../translations';
import { formatTranslation } from '../translations';
import { ArticleHistory, latestNote } from './ArticleHistory';
import { FormField } from '@agt/core/ui/FormField';
import { DetailsDialog } from '@agt/core/ui/DetailsDialog';
import { ReviewNote } from '@agt/core/ui/Review';
import { SendIcon, SlidersIcon } from '@agt/core/ui/Icons';
import { ImageDialog } from '@agt/core/ui/ImageDialog';
import { Chip } from '@agt/core/ui/Chip';
import { SafeImage } from '@agt/core/ui/Markdown';
import { TitleBar } from '@agt/core/ui/TitleBar';
import { StatusChip, revisionStatus } from './ArticleLists';
import { TextField } from '@agt/core/ui/TextField';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { useUnsavedWork } from '@agt/core/ui/useUnsavedWork';

/** The form's state: the writer's fields, and an Editor's final level and Announce on Discord for an approved article. */
interface FormState {
  title: string;
  summary: string;
  body: string;
  releaseDate: string;
  location: string;
  categoryId: string;
  civilizationId: string;
  suggestedLevel: number;
  /** The cover image (#9), kept as stored until the form offers to change it. */
  coverUploadId: string;
  coverUrl: string;
  coverAlt: string;
  securityLevel: number;
  announce: boolean;
}

const APPROVED = ['scheduled', 'published', 'unpublished'];
/** The fields of the page itself; the others are in the Details dialog, which opens on an error in one of them. */
const PAGE_FIELDS = ['title', 'categoryId', 'body'];
const AUTOSAVE_MS = 2500;

function formOf(article: ManagedArticle | null, content?: RevisionContent): FormState {
  if (!article) {
    return {
      title: '', summary: '', body: '', releaseDate: utcToday(), location: '', categoryId: '', civilizationId: '', suggestedLevel: 0,
      coverUploadId: '', coverUrl: '', coverAlt: '', securityLevel: 0, announce: false,
    };
  }
  return {
    title: content?.title ?? article.title, summary: content?.summary ?? article.summary, body: content?.body ?? article.body,
    releaseDate: article.releaseDate, location: content?.location ?? article.location, categoryId: article.category.id,
    civilizationId: article.civilization?.id ?? '', suggestedLevel: article.suggestedLevel,
    coverUploadId: article.coverUploadId ?? '', coverUrl: article.coverUrl, coverAlt: article.coverAlt,
    securityLevel: article.securityLevel ?? article.suggestedLevel, announce: article.announce,
  };
}

const fieldsOf = (form: FormState): ArticleFields => ({
  title: form.title, summary: form.summary, body: form.body, releaseDate: form.releaseDate, location: form.location,
  categoryId: form.categoryId, civilizationId: form.civilizationId || null, suggestedLevel: form.suggestedLevel,
  coverUploadId: form.coverUploadId || null, coverUrl: form.coverUrl, coverAlt: form.coverAlt,
});

const contentOf = (form: FormState): RevisionContent => ({ title: form.title, summary: form.summary, body: form.body, location: form.location });

interface WritePageProps {
  /** The article being edited, or null for a new one. */
  id: string | null;
  member: MemberSession;
  translations: Translations;
  locale: string;
  offsetMinutes: number;
  /** The new article's ID after its first save, for the address bar. */
  onCreated: (id: string) => void;
  /** After a submission or a proposed edit: back to My articles with a status message. */
  onDone: (message: string) => void;
  /** Something changed that the header counts count. */
  onChanged: () => void;
  /** `uploads.maxImageBytes`, for the image check before sending (FE-6). */
  maxImageBytes: number;
  /** Whether the editor's action bar stays below the header, a choice every page shares. */
  toolbarPinned: boolean;
  onPinToolbar: (pinned: boolean) => void;
  /** The editor's Close, with the article as last saved: null for a new one that never was. */
  onClose: (article: ManagedArticle | null) => void;
}

/**
 * `?page=write` (#8, plan §4, §5.1, §6): the title, the category and the page's buttons, then the suite's Markdown
 * editor; everything else about the article is in **Details**. The editor's Save only saves. A draft also saves itself
 * as its author types, and goes to the Editors only with **Submit for review**. Editors edit approved articles in place,
 * with the final level and Announce on Discord; a Reporter's edit of their published article is a draft of its own,
 * which waits for an Editor once it is submitted, while the published text stays live.
 */
export function WritePage({ id, member, translations: t, locale, offsetMinutes, onCreated, onDone, onChanged, maxImageBytes, toolbarPinned, onPinToolbar, onClose }: WritePageProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [article, setArticle] = useState<ManagedArticle | null>(null);
  const [form, setForm] = useState<FormState>(() => formOf(null));
  const [categories, setCategories] = useState<Category[]>([]);
  const [civilizations, setCivilizations] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const notices = usePageNotices();
  /** Drafts save themselves while the author types: the page says so in one quiet place, not in the notification bar. */
  const [autosaved, setAutosaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  /** The dialog that uploads a cover image (#9), over Details. */
  const [coverDialog, setCoverDialog] = useState(false);
  /** The path of the cover upload, to show it: the stored cover's, or a new upload's. */
  const [coverPreview, setCoverPreview] = useState('');
  // Saves run one after another, each sending the form as it is when it starts (refs, not the render's values), so
  // text typed during a save is never lost: `changes` counts edits, and the form stays dirty until a save sent them all.
  const formRef = useRef(form);
  const articleRef = useRef<ManagedArticle | null>(null);
  const changes = useRef(0);
  const savedChanges = useRef(0);
  const saveQueue = useRef<Promise<unknown>>(Promise.resolve());

  const labels: Record<string, string> = {
    title: t.fieldTitle, summary: t.fieldSummary, body: t.fieldBody, releaseDate: t.fieldReleaseDate, location: t.columnLocation,
    categoryId: t.columnCategory, civilizationId: t.fieldCivilization, suggestedLevel: t.fieldSuggestedLevel,
    securityLevel: t.columnLevel, announce: t.fieldAnnounce, coverUploadId: t.coverImage, coverUrl: t.coverUrl, coverAlt: t.imageAlt,
  };
  /**
   * Shows field errors. After the writer's own Save or Submit (`reveal`), Details opens if only fields in it are in
   * error, so they are never hidden; an autosave only marks its button.
   */
  const showErrors = (errors: FieldError[], reveal = false) => {
    setFields(Object.fromEntries(errors.map((error) => [error.field, fieldErrorText(error, labels[error.field] ?? error.field, t)])));
    if (reveal && errors.length > 0 && !errors.some((error) => PAGE_FIELDS.includes(error.field))) setDetailsOpen(true);
  };
  const fail = (error: unknown, reveal = false) => {
    if (error instanceof ApiError && error.fields?.length) showErrors(error.fields, reveal);
    else notices.show('error', errorText(error, t));
  };

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      id ? getManagedArticle(id, controller.signal) : Promise.resolve(null),
      getCategories(controller.signal),
      getCivilizations(controller.signal),
    ]).then(([loaded, active, selected]) => {
      setArticle(loaded);
      articleRef.current = loaded;
      // A Reporter's proposed edit is what they keep editing (plan §4); otherwise the article as it is.
      const proposing = loaded && loaded.actions.includes('propose') && !loaded.actions.includes('edit');
      const next = formOf(loaded, proposing && loaded.revision ? loaded.revision.content : undefined);
      if (!loaded && active[0]) next.categoryId = active[0].id;
      setForm(next);
      formRef.current = next;
      if (loaded?.coverUploadId && loaded.cover) setCoverPreview(loaded.cover.url);
      // A retired category or an unselected civilization stays offered on the article that has it.
      setCategories(loaded && !active.some((category) => category.id === loaded.category.id)
        ? [...active, { ...loaded.category, position: active.length + 1, active: false }] : active);
      setCivilizations(loaded?.civilization && !selected.some((entry) => entry.id === loaded.civilization!.id)
        ? [...selected, loaded.civilization] : selected);
      setLoading(false);
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      setLoadError(error instanceof ApiError && error.status === 404 ? t.articleUnavailable : errorText(error, t));
      setLoading(false);
    });
    return () => controller.abort();
    // Only the first load: later saves keep the form as typed.
  }, []);

  useEffect(() => {
    if (loadError) headingRef.current?.focus();
  }, [loadError]);

  const approved = article !== null && APPROVED.includes(article.status);
  const canEdit = article === null || article.actions.includes('edit');
  /** A Reporter's proposed edit of their published article (plan §4). */
  const proposing = article !== null && !canEdit && article.actions.includes('propose');
  const editable = canEdit || proposing;
  /** Nobody else has it yet: it may be incomplete, and saves itself. */
  const isDraft = article === null || (proposing ? !article.revision || article.revision.status === 'draft' : article.status === 'draft');
  const canSubmit = article === null || article.actions.includes('submit') || (proposing && article.revision?.status !== 'submitted');
  const editorApproved = approved && canEdit;
  /** A read-only article, or one being submitted: its fields cannot be changed, only read. */
  const locked = !editable || busy;
  const maxLevel = member.securityLevel;
  const levels = Array.from({ length: maxLevel + 1 }, (_, level) => level);

  /**
   * Saves the form: creates the draft at its first save, then replaces it at its version. Queued behind a save in
   * flight; returns the saved article, or null after a failure (shown).
   */
  const latest = useRef({ fail, onCreated, t });
  latest.current = { fail, onCreated, t };
  const save = useCallback((quiet: boolean): Promise<ManagedArticle | null> => {
    const run = async (): Promise<ManagedArticle | null> => {
      const { fail, onCreated, t } = latest.current;
      const current = articleRef.current;
      const sent = formRef.current;
      const count = changes.current;
      const proposal = current !== null && !current.actions.includes('edit') && current.actions.includes('propose');
      const draft = current === null || (proposal ? !current.revision || current.revision.status === 'draft' : current.status === 'draft');
      const finalLevel = current !== null && APPROVED.includes(current.status) && current.actions.includes('edit');
      notices.clear();
      try {
        const result = current === null
          ? await createArticle(fieldsOf(sent))
          : proposal ? await saveRevision(current, contentOf(sent))
            : await updateArticle(current, { ...fieldsOf(sent), ...(finalLevel ? { securityLevel: sent.securityLevel, announce: sent.announce } : {}) });
        articleRef.current = result.article;
        setArticle(result.article);
        savedChanges.current = count;
        setDirty(changes.current !== count);
        setFields({});
        if (current === null) onCreated(result.article.id);
        if (!quiet) notices.show('success', draft ? t.draftSaved : t.changesSaved);
        return result.article;
      } catch (error) {
        fail(error, !quiet);
        return null;
      }
    };
    const next = saveQueue.current.then(run);
    saveQueue.current = next;
    return next;
  }, []);

  /** The saved article with every change so far: waits for a save in flight, then saves what is left. */
  const saveAll = async (): Promise<ManagedArticle | null> => {
    await saveQueue.current;
    const current = articleRef.current;
    return current === null || changes.current !== savedChanges.current || (proposing && !current.revision) ? save(true) : current;
  };

  // Drafts are saved on the server a moment after the author stops typing.
  useEffect(() => {
    if (!dirty || !isDraft || !editable) return undefined;
    const timer = setTimeout(() => void save(true).then((saved) => { if (saved) setAutosaved(true); }), AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [dirty, form, isDraft, editable, save]);

  // A draft is saved on the way out; for anything else, leaving asks first.
  const unsaved = useUnsavedWork({
    t, dirty, save: isDraft && editable && !busy ? async () => (await saveAll()) !== null && changes.current === savedChanges.current : null,
  });

  const change = (next: Partial<FormState>) => {
    formRef.current = { ...formRef.current, ...next };
    changes.current += 1;
    setForm(formRef.current);
    setDirty(true);
    setAutosaved(false);
  };

  /** FE-6: the server's rules first; it stays the authority. */
  const checked = (): boolean => {
    const result = validateArticleInput(fieldsOf(formRef.current));
    if (!result.ok) { showErrors(result.errors, true); return false; }
    return true;
  };

  /** Save, by its button or Enter in the title. A draft may be incomplete; what others see may not. */
  function saveNow() {
    if (!locked && (isDraft || checked())) void save(false);
  }

  async function submit() {
    notices.clear();
    if (!checked()) return;
    setBusy(true);
    try {
      const saved = await saveAll();
      if (!saved) return;
      if (proposing) await decideRevision(saved, 'submit');
      else await transitionArticle(saved, 'submit');
      onChanged();
      unsaved.finish(() => onDone(proposing ? t.revisionSubmitted : t.articleSubmitted));
    } catch (error) {
      fail(error, true);
    } finally {
      setBusy(false);
    }
  }

  async function withdrawOwnRevision() {
    notices.clear();
    setBusy(true);
    try {
      // A save in flight changes the version this needs.
      await saveQueue.current;
      if (!articleRef.current) return;
      await decideRevision(articleRef.current, 'withdraw');
      onChanged();
      unsaved.finish(() => onDone(t.revisionWithdrawn));
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <p className="loading-note" role="status">{t.loadingArticle}</p>;
  if (loadError) {
    return (
      <section className="state-panel" aria-labelledby="write-title">
        <h1 id="write-title" ref={headingRef} tabIndex={-1}>{t.articleUnavailableHeading}</h1>
        <p role="alert">{loadError}</p>
      </section>
    );
  }

  const note = article ? latestNote(article.events, proposing) : null;
  const heading = proposing ? t.proposeEditHeading : article ? t.editArticleHeading : t.writeHeading;
  const levelLabel = (level: number) => `${level} · ${t[`securityLevel.${level}` as keyof Translations]}`;
  const submitLabel = proposing ? (article.revision?.status === 'changes_requested' ? t.resubmit : t.submitRevision)
    : article !== null && article.status !== 'draft' ? t.resubmit : t.submitForReview;
  /** What the closed Details dialog holds that a writer checks first. */
  const facts = [
    { label: t.fieldReleaseDate, value: form.releaseDate ? formatReleaseDate(form.releaseDate, locale) : '' },
    ...(proposing ? [] : [{ label: approved ? t.columnLevel : t.fieldSuggestedLevel, value: levelLabel(approved ? form.securityLevel : form.suggestedLevel) }]),
  ];
  const detailsInvalid = Object.keys(fields).some((field) => !PAGE_FIELDS.includes(field));

  return (
    <section className="write-page" aria-labelledby="write-title">
      <TitleBar id="write-title" title={heading}
        fields={(
          <>
            <TextField label={t.fieldTitle} disabled={locked} value={form.title} maxLength={ARTICLE_LIMITS.title.max} required error={fields.title}
              onChange={(event) => change({ title: event.target.value })} />
            <FormField label={t.columnCategory} error={fields.categoryId}>
              {(control) => (
                <select {...control} disabled={locked || proposing} value={form.categoryId} required onChange={(event) => change({ categoryId: event.target.value })}>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id} disabled={!category.active}>{category.name}</option>
                  ))}
                </select>
              )}
            </FormField>
            <button type="button" className="button button-secondary" aria-haspopup="dialog"
              onClick={() => setDetailsOpen(true)}>
              <SlidersIcon />{detailsInvalid ? formatTranslation(t.editorNeedsAttention, { name: t.detailsButton }) : t.detailsButton}
            </button>
            {canSubmit && editable && (
              <button type="button" className="button button-primary" disabled={busy} onClick={() => void submit()}><SendIcon />{submitLabel}</button>
            )}
            {proposing && article.actions.includes('withdrawRevision') && (
              <button type="button" className="button danger" disabled={busy} onClick={() => void withdrawOwnRevision()}>{t.withdrawRevision}</button>
            )}
          </>
        )}
        onSubmit={saveNow}
        chips={(
          <>
            {article ? <StatusChip article={article} translations={t} /> : <Chip>{t.statusNew}</Chip>}
            {proposing && article.revision && <Chip tone="warning">{revisionStatus(article.revision, t)}</Chip>}
            {!proposing && (form.coverUploadId || form.coverUrl) && <Chip>{t.coverSet}</Chip>}
            <span className="write-saved" role="status">{autosaved && t.draftSaved}</span>
          </>
        )}
        facts={facts} />
      {!editable && <p className="admin-notice">{t.readOnlyArticle}</p>}
      {proposing && <p className="admin-notice">{t.proposeEditNotice}</p>}
      {editorApproved && article?.status === 'published' && <p className="admin-notice">{t.editInPlaceNotice}</p>}
      {note && <ReviewNote t={t} name={note.actorName}>{note.note}</ReviewNote>}
      <MarkdownEditor t={t} locale={locale} text={form.body} onChange={(body) => change({ body })} onSave={saveNow}
        onClose={() => onClose(articleRef.current)} readOnly={locked} error={fields.body} maxLength={ARTICLE_LIMITS.body.max}
        maxImageBytes={maxImageBytes} pinned={toolbarPinned} onPin={onPinToolbar} />
      {detailsOpen && (
        <DetailsDialog t={t} title={t.articleDetails} disabled={locked} onClose={() => setDetailsOpen(false)}>
          <FormField label={t.fieldSummary} error={fields.summary}
            help={formatTranslation(t.summaryHelp, { count: [...form.summary].length, max: ARTICLE_LIMITS.summary.max })}>
            {(control) => (
              <textarea {...control} rows={3} value={form.summary} maxLength={ARTICLE_LIMITS.summary.max}
                onChange={(event) => change({ summary: event.target.value })} />
            )}
          </FormField>
          <div className="write-row">
            <TextField label={t.fieldReleaseDate} type="date" value={form.releaseDate} required error={fields.releaseDate}
              readOnly={proposing} help={t.releaseDateHelp} onChange={(event) => change({ releaseDate: event.target.value })} />
            <TextField label={t.columnLocation} value={form.location} maxLength={ARTICLE_LIMITS.location.max} error={fields.location}
              onChange={(event) => change({ location: event.target.value })} />
          </div>
          {!proposing && (
            <div className="write-row">
              <FormField label={t.fieldCivilization} error={fields.civilizationId} help={t.civilizationHelp}>
                {(control) => (
                  <select {...control} value={form.civilizationId} onChange={(event) => change({ civilizationId: event.target.value })}>
                    <option value="">{t.noCivilization}</option>
                    {civilizations.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                  </select>
                )}
              </FormField>
            </div>
          )}
          {!proposing && !approved && (
            <FormField label={t.fieldSuggestedLevel} error={fields.suggestedLevel} help={t.suggestedLevelHelp}>
              {(control) => (
                <select {...control} value={form.suggestedLevel} onChange={(event) => change({ suggestedLevel: Number(event.target.value) })}>
                  {levels.map((level) => <option key={level} value={level}>{levelLabel(level)}</option>)}
                  {form.suggestedLevel > maxLevel && <option value={form.suggestedLevel}>{levelLabel(form.suggestedLevel)}</option>}
                </select>
              )}
            </FormField>
          )}
          {editorApproved && (
            <div className="write-row">
              <FormField label={t.columnLevel} error={fields.securityLevel} help={t.finalLevelHelp}>
                {(control) => (
                  <select {...control} value={form.securityLevel}
                    onChange={(event) => {
                      const level = Number(event.target.value);
                      change({ securityLevel: level, announce: level > 0 ? false : form.announce });
                    }}>
                    {levels.map((level) => <option key={level} value={level}>{levelLabel(level)}</option>)}
                  </select>
                )}
              </FormField>
              <div className="text-field">
                <label className="checkbox-field">
                  <input type="checkbox" checked={form.announce} disabled={form.securityLevel > 0}
                    onChange={(event) => change({ announce: event.target.checked })} />
                  {t.fieldAnnounce}
                </label>
                <small className="field-help">{t.announceHelp}</small>
                {fields.announce && <small className="field-error">{fields.announce}</small>}
              </div>
            </div>
          )}
          {!proposing && (
            <fieldset className="write-cover">
              <legend>{t.coverImage}</legend>
              <p className="field-help">{t.coverHelp}</p>
              {(form.coverUploadId ? coverPreview : form.coverUrl) && (
                <div className="write-cover-preview">
                  <SafeImage key={form.coverUploadId ? coverPreview : form.coverUrl} className="cover-image"
                    src={form.coverUploadId ? coverPreview : form.coverUrl} alt={form.coverAlt} fallbackAlt={t.coverImage} />
                </div>
              )}
              {fields.coverUploadId && <p className="field-error">{fields.coverUploadId}</p>}
              <div className="form-actions write-cover-actions">
                <button type="button" className="button button-secondary" onClick={() => setCoverDialog(true)}>
                  {form.coverUploadId ? t.replaceCover : t.uploadCover}
                </button>
                {(form.coverUploadId || form.coverUrl) && (
                  <button type="button" className="button button-secondary"
                    onClick={() => { change({ coverUploadId: '', coverUrl: '', coverAlt: '' }); setCoverPreview(''); }}>
                    {t.removeCover}
                  </button>
                )}
              </div>
              {!form.coverUploadId && (
                <TextField label={t.coverUrl} type="url" inputMode="url" value={form.coverUrl} maxLength={ARTICLE_LIMITS.coverUrl.max}
                  error={fields.coverUrl} help={t.coverUrlHelp} onChange={(event) => change({ coverUrl: event.target.value })} />
              )}
              {(form.coverUploadId || form.coverUrl) && (
                <TextField label={t.imageAlt} value={form.coverAlt} maxLength={ARTICLE_LIMITS.coverAlt.max} required
                  error={fields.coverAlt} help={t.imageAltHelp} onChange={(event) => change({ coverAlt: event.target.value })} />
              )}
            </fieldset>
          )}
        </DetailsDialog>
      )}
      {coverDialog && (
        <ImageDialog t={t} locale={locale} maxBytes={maxImageBytes} title={t.uploadCover} confirmLabel={t.uploadCover} initialAlt={form.coverAlt}
          onCancel={() => setCoverDialog(false)}
          onDone={(upload, alt) => {
            change({ coverUploadId: upload.id, coverUrl: '', coverAlt: alt });
            setCoverPreview(upload.url);
            notices.show('success', t.coverUploaded);
            setCoverDialog(false);
          }} />
      )}
      {article && <ArticleHistory events={article.events} translations={t} locale={locale} offsetMinutes={offsetMinutes} />}
      {unsaved.dialog}
    </section>
  );
}

/** Whether a member may write: Reporters and above (plan §3). */
export const canWrite = (member: MemberSession | null | undefined): boolean => member != null && roleAtLeast(member.role, 'Reporter');
