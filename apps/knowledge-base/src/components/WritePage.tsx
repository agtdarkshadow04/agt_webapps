import { useEffect, useRef, useState } from 'react';
import { ApiError } from '@agt/core/lib/client';
import { getDraft, getDraftOf } from '@agt/core/lib/drafts';
import { errorText, fieldErrorText } from '@agt/core/lib/errors';
import type { FieldError } from '@agt/core/lib/errors';
import { SECURITY_LEVELS } from '@agt/core/lib/members';
import type { MemberSession, SecurityLevel } from '@agt/core/lib/members';
import { formatTranslation } from '@agt/core/lib/translations';
import { ChangedMeanwhile } from '@agt/core/ui/ChangedMeanwhile';
import { RemovableChip } from '@agt/core/ui/Chip';
import { FormField } from '@agt/core/ui/FormField';
import { CoverImageIcon, TagIcon } from '@agt/core/ui/Icons';
import { TextField } from '@agt/core/ui/TextField';
import { TitleBar } from '@agt/core/ui/TitleBar';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { useDraft } from '@agt/core/ui/useDraft';
import { MarkdownEditor } from '@agt/markdown-editor/ui/MarkdownEditor';
import { getArticle, saveArticle } from '../lib/articleApi';
import { ARTICLE_LIMITS, articleErrors, asDraft, canEdit, isModerator, thumbnailIdOf } from '../lib/articles';
import type { Article, ArticleInput, DraftArticle } from '../lib/articles';
import { saveTag } from '../lib/tagApi';
import { colorOfName } from '../lib/tags';
import type { Tag } from '../lib/tags';
import type { Translations } from '../translations';
import { Comparison } from './Comparison';
import { MissingArticle } from './MissingArticle';
import { TagChip } from './TagChip';
import { TagPicker } from './TagPicker';
import { THUMBNAIL_DIALOG, ThumbnailDialog } from './ThumbnailDialog';

interface WritePageProps {
  t: Translations;
  locale: string;
  member: MemberSession;
  /** `articles.defaultLevel`. */
  newLevel: SecurityLevel;
  /** Every tag, or null until they are loaded. */
  tags: Tag[] | null;
  /** Loads the tags again. */
  onTagsChanged: () => Promise<unknown>;
  /** The article to edit, or null for a new one. */
  id: string | null;
  /** The draft of a new article to go on with. */
  draftId: string | null;
  maxImageBytes: number;
  pinned: boolean;
  onPin: (pinned: boolean) => void;
  /** The new article has a draft now, with its ID, or no longer. */
  onNewDraft: (draftId: string | null) => void;
  /** The number of the member's drafts has changed. */
  onDrafts: () => void;
  /** After the first save of a new article. */
  onCreated: (id: string) => void;
  /** Close, with the article as last saved, or null if it never was. */
  onClose: (article: Article | null) => void;
  onHome: () => void;
}

/**
 * Writing an article: its title, level and tags in the title bar, and the suite's Markdown editor for its text. Readers see
 * what was last saved; until then the writer has a draft that saves itself.
 */
export function WritePage({ t, locale, member, newLevel, tags, onTagsChanged, id, draftId, maxImageBytes, pinned, onPin, onNewDraft, onDrafts, onCreated, onClose, onHome }: WritePageProps) {
  /** The article as readers have it. */
  const [article, setArticle] = useState<Article | null>(null);
  /** The version that this page changes. The article has a later one once somebody else has changed it. */
  const [base, setBase] = useState(0);
  const [text, setText] = useState({ title: '', body: '' });
  /** Null until the writer chooses one: then it is the usual level of a new article. */
  const [level, setLevel] = useState<SecurityLevel | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  /** Its address. */
  const [thumbnail, setThumbnail] = useState<string | null>(null);
  const [comparing, setComparing] = useState(false);
  const [choosingThumbnail, setChoosingThumbnail] = useState(false);
  const [loading, setLoading] = useState(id !== null || draftId !== null);
  const [failure, setFailure] = useState<unknown>(null);
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [saving, setSaving] = useState(false);
  const notices = usePageNotices();

  /** Shows an article, a draft, or with null an empty form. */
  const show = (written: DraftArticle | null) => {
    setText({ title: written?.title ?? '', body: written?.body ?? '' });
    setLevel(written && (Math.min(written.securityLevel, member.securityLevel) as SecurityLevel));
    setChosen(written?.tagIds ?? []);
    setThumbnail(written?.thumbnail || null);
  };

  useEffect(() => {
    if (id === null && draftId === null) return undefined;
    const controller = new AbortController();
    const { signal } = controller;
    Promise.all([
      id === null ? null : getArticle(id, signal),
      id === null ? getDraft<DraftArticle>(draftId!, signal) : getDraftOf<DraftArticle>(id, signal),
    ]).then(([loaded, begun]) => {
      setArticle(loaded);
      setBase(begun?.target?.version ?? loaded?.version ?? 0);
      if (begun) draft.begin(begun);
      show(begun?.content ?? (loaded && asDraft(loaded)));
      setLoading(false);
    }).catch((error: unknown) => { if (!signal.aborted) setFailure(error); });
    return () => controller.abort();
    // Only once: after the first save of a new article, the page goes on with what it has.
  }, []);

  // As they are named now, without those that have been deleted meanwhile.
  const exists = (tagId: string) => !tags || tags.some((tag) => tag.id === tagId);
  const shownTags = chosen.flatMap((tagId) => (tags ?? article?.tags ?? []).find((tag) => tag.id === tagId) ?? []);
  const form: ArticleInput = { ...text, tagIds: chosen.filter(exists), thumbnailId: thumbnailIdOf({ thumbnail }), securityLevel: level ?? (Math.min(newLevel, member.securityLevel) as SecurityLevel) };
  const latestForm = useRef(form);
  latestForm.current = form;
  // The server trims the title.
  const differs = form.title.trim() !== (article?.title ?? '') || form.body !== (article?.body ?? '')
    || (article !== null && form.securityLevel !== article.securityLevel) || thumbnail !== (article?.thumbnail ?? null)
    || form.tagIds.join() !== (article?.tags ?? []).map((tag) => tag.id).filter(exists).join();
  const isNew = useRef(id === null);
  const locked = article !== null && !canEdit(member, article);
  const isOutdated = article !== null && article.version !== base;
  // What somebody else saved is what this writer has: there is nothing to compare.
  useEffect(() => {
    if (isOutdated && !differs) setBase(article.version);
  }, [isOutdated, differs]);
  const draft = useDraft({
    t, differs, locked, content: { ...text, securityLevel: form.securityLevel, tagIds: chosen, thumbnail: thumbnail ?? '' } satisfies DraftArticle,
    target: article && { id: article.id, version: base },
    onError: (error) => notices.show('error', errorText(error, t)),
    // "Article saved." is no longer true.
    onDraft: (created) => { if (created) notices.clear(); if (isNew.current) onNewDraft(created); onDrafts(); },
  });
  const labels: Record<string, string> = { title: t.fieldTitle, body: t.fieldBody, tagIds: t.tags, thumbnailId: t.thumbnail, securityLevel: t.accountSecurityLevel };
  const errorOf = (field: keyof ArticleInput) => {
    const error = errors.find((candidate) => candidate.field === field);
    return error && fieldErrorText(error, labels[field], t);
  };

  async function save() {
    if (saving || locked) return;
    notices.clear();
    const problems = articleErrors(form, member.securityLevel);
    setErrors(problems);
    if (problems.length > 0) return;
    if (isOutdated) { setComparing(true); return; }
    setSaving(true);
    try {
      // What is typed while this runs stays in the form, as a draft.
      await draft.publish(async (begun) => {
        const saved = await saveArticle(article && { id: article.id, version: base }, latestForm.current, begun);
        setArticle(saved);
        setBase(saved.version);
        if (!article) { isNew.current = false; onCreated(saved.id); }
        return saved;
      });
      notices.show('success', t.articleSaved);
    } catch (error) {
      if (error instanceof ApiError && error.fields?.length) {
        setErrors(error.fields);
        // Somebody deleted one of the tags.
        if (error.fields.some(({ field }) => field === 'tagIds')) void onTagsChanged().catch(() => undefined);
      } else if (article && error instanceof ApiError && error.code === 'article_changed') {
        await getArticle(article.id).then((now) => { setArticle(now); setComparing(true); })
          .catch((failed: unknown) => notices.show('error', errorText(failed, t)));
      } else notices.show('error', errorText(error, t));
    } finally {
      setSaving(false);
    }
  }

  const toggleTag = ({ id: tagId }: Tag) => setChosen((now) => (now.includes(tagId) ? now.filter((other) => other !== tagId) : [...now, tagId]));
  async function createTag(name: string) {
    notices.clear();
    try {
      const tag = await saveTag(null, { name, color: colorOfName(name) });
      await onTagsChanged();
      toggleTag(tag);
    } catch (error) {
      notices.show('error', error instanceof ApiError && error.fields?.length ? fieldErrorText(error.fields[0], t.tagName, t) : errorText(error, t));
    }
  }

  if (failure instanceof ApiError && failure.status === 404) return <MissingArticle t={t} onHome={onHome} />;
  if (failure !== null) return <p className="error-note" role="alert">{errorText(failure, t)}</p>;
  if (loading) return <p className="loading-note" role="status">{t.loading}</p>;

  return (
    <section aria-labelledby="write-title">
      <TitleBar id="write-title" title={article ? t.editArticle : t.newArticle} onSubmit={() => void save()}
        fields={(
          <>
            <TextField label={t.fieldTitle} disabled={locked} value={form.title} maxLength={ARTICLE_LIMITS.title.max} required error={errorOf('title')}
              onChange={(event) => setText({ ...text, title: event.target.value })} />
            <FormField label={t.accountSecurityLevel} error={errorOf('securityLevel')}>
              {(control) => (
                <select {...control} disabled={locked} value={form.securityLevel} onChange={(event) => setLevel(Number(event.target.value) as SecurityLevel)}>
                  {SECURITY_LEVELS.filter((level) => level <= member.securityLevel).map((level) => <option key={level} value={level}>{level} · {t[`securityLevel.${level}`]}</option>)}
                </select>
              )}
            </FormField>
            <TagPicker t={t} tags={tags ?? []} chosen={form.tagIds} disabled={locked || !tags} error={errorOf('tagIds')} onToggle={toggleTag}
              onCreate={isModerator(member) ? createTag : null} />
            <button className="button button-secondary" type="button" disabled={locked} aria-haspopup="dialog" aria-expanded={choosingThumbnail} aria-controls={THUMBNAIL_DIALOG}
              onClick={() => setChoosingThumbnail(true)}><CoverImageIcon />{t.thumbnail}</button>
            <button className="button danger" type="button" disabled={saving || !draft.exists} onClick={draft.discard}>{t.discardDraft}</button>
          </>
        )}
        chips={(
          <>
            {shownTags.map((tag) => (locked ? <TagChip key={tag.id} tag={tag} /> : (
              <RemovableChip key={tag.id} color={tag.color} icon={<TagIcon />} removeLabel={formatTranslation(t.removeTag, { name: tag.name })} onRemove={() => toggleTag(tag)}>{tag.name}</RemovableChip>
            )))}
            {draft.status}
          </>
        )} />
      {locked && <p className="admin-notice">{t.protectedArticle}</p>}
      {isOutdated && !locked && (
        <ChangedMeanwhile t={t} open={comparing} onOpen={setComparing} onKeep={() => setBase(article.version)}>
          <Comparison t={t} from={article} to={{ ...article, ...text, securityLevel: form.securityLevel, tags: shownTags, thumbnail }} names={[t.asItIsNow, t.yourVersion]} />
        </ChangedMeanwhile>
      )}
      {errorOf('thumbnailId') && <p className="field-error" role="alert">{errorOf('thumbnailId')}</p>}
      <MarkdownEditor t={t} locale={locale} text={form.body} onChange={(body) => setText((now) => ({ ...now, body }))} onSave={() => void save()}
        onClose={() => onClose(article)} readOnly={locked} error={errorOf('body')} maxLength={ARTICLE_LIMITS.body.max} maxImageBytes={maxImageBytes}
        pinned={pinned} onPin={onPin} />
      {choosingThumbnail && (
        <ThumbnailDialog t={t} locale={locale} value={thumbnail} text={form.body} maxImageBytes={maxImageBytes} onChange={setThumbnail} onClose={() => setChoosingThumbnail(false)} />
      )}
      {draft.dialog(() => { show(article && asDraft(article)); setBase(article?.version ?? 0); setErrors([]); })}
    </section>
  );
}
