import { useEffect, useState } from 'react';
import { ApiError } from '@agt/core/lib/client';
import { errorText, fieldErrorText } from '@agt/core/lib/errors';
import type { FieldError } from '@agt/core/lib/errors';
import { SECURITY_LEVELS } from '@agt/core/lib/members';
import type { MemberSession, SecurityLevel } from '@agt/core/lib/members';
import { formatTranslation } from '@agt/core/lib/translations';
import { RemovableChip } from '@agt/core/ui/Chip';
import { FormField } from '@agt/core/ui/FormField';
import { CoverImageIcon, TagIcon } from '@agt/core/ui/Icons';
import { TextField } from '@agt/core/ui/TextField';
import { TitleBar } from '@agt/core/ui/TitleBar';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { useUnsavedWork } from '@agt/core/ui/useUnsavedWork';
import { MarkdownEditor } from '@agt/markdown-editor/ui/MarkdownEditor';
import { getArticle, saveArticle } from '../lib/articleApi';
import { ARTICLE_LIMITS, articleErrors, canEdit, isModerator, thumbnailIdOf } from '../lib/articles';
import type { Article, ArticleInput } from '../lib/articles';
import { saveTag } from '../lib/tagApi';
import { colorOfName } from '../lib/tags';
import type { Tag } from '../lib/tags';
import type { Translations } from '../translations';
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
  maxImageBytes: number;
  pinned: boolean;
  onPin: (pinned: boolean) => void;
  /** After the first save of a new article. */
  onCreated: (id: string) => void;
  /** Close, with the article as last saved, or null if it never was. */
  onClose: (article: Article | null) => void;
  onHome: () => void;
}

/** Writing an article: its title, level and tags in the title bar, and the suite's Markdown editor for its text. */
export function WritePage({ t, locale, member, newLevel, tags, onTagsChanged, id, maxImageBytes, pinned, onPin, onCreated, onClose, onHome }: WritePageProps) {
  /** The article as last saved. Its version tells the server what this page changes. */
  const [article, setArticle] = useState<Article | null>(null);
  const [text, setText] = useState({ title: '', body: '' });
  /** Null until the writer chooses one: then it is the usual level of a new article. */
  const [level, setLevel] = useState<SecurityLevel | null>(null);
  const [chosen, setChosen] = useState<Tag[]>([]);
  /** Its address. */
  const [thumbnail, setThumbnail] = useState<string | null>(null);
  const [choosingThumbnail, setChoosingThumbnail] = useState(false);
  const [loading, setLoading] = useState(id !== null);
  const [failure, setFailure] = useState<unknown>(null);
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [saving, setSaving] = useState(false);
  const notices = usePageNotices();

  useEffect(() => {
    if (id === null) return undefined;
    const controller = new AbortController();
    getArticle(id, controller.signal)
      .then((loaded) => { setArticle(loaded); setText({ title: loaded.title, body: loaded.body }); setLevel(loaded.securityLevel); setChosen(loaded.tags); setThumbnail(loaded.thumbnail); setLoading(false); })
      .catch((error: unknown) => { if (!controller.signal.aborted) setFailure(error); });
    return () => controller.abort();
    // Only once: after the first save of a new article, the page goes on with what it has.
  }, []);

  // As they are named now, without those that have been deleted meanwhile.
  const shownTags = tags ? chosen.flatMap(({ id: tagId }) => tags.find((tag) => tag.id === tagId) ?? []) : chosen;
  const form: ArticleInput = { ...text, tagIds: shownTags.map((tag) => tag.id), thumbnailId: thumbnailIdOf({ thumbnail }), securityLevel: level ?? (Math.min(newLevel, member.securityLevel) as SecurityLevel) };
  // The server trims the title.
  const dirty = form.title.trim() !== (article?.title ?? '') || form.body !== (article?.body ?? '')
    || (article !== null && form.securityLevel !== article.securityLevel) || thumbnail !== (article?.thumbnail ?? null)
    || form.tagIds.join() !== (article?.tags ?? []).map((tag) => tag.id).filter((tagId) => !tags || tags.some((tag) => tag.id === tagId)).join();
  const unsaved = useUnsavedWork({ t, dirty });
  const locked = article !== null && !canEdit(member, article);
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
    setSaving(true);
    try {
      // What is typed while this runs stays in the form, unsaved.
      const saved = await saveArticle(article, form);
      setArticle(saved);
      if (!article) onCreated(saved.id);
      notices.show('success', t.articleSaved);
    } catch (error) {
      if (error instanceof ApiError && error.fields?.length) {
        setErrors(error.fields);
        // Somebody deleted one of the tags.
        if (error.fields.some(({ field }) => field === 'tagIds')) void onTagsChanged().catch(() => undefined);
      } else notices.show('error', errorText(error, t));
    } finally {
      setSaving(false);
    }
  }

  const toggleTag = (tag: Tag) =>
    setChosen((now) => (now.some((other) => other.id === tag.id) ? now.filter((other) => other.id !== tag.id) : [...now, tag]));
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
          </>
        )}
        chips={shownTags.length > 0 && shownTags.map((tag) => (locked ? <TagChip key={tag.id} tag={tag} /> : (
          <RemovableChip key={tag.id} color={tag.color} icon={<TagIcon />} removeLabel={formatTranslation(t.removeTag, { name: tag.name })} onRemove={() => toggleTag(tag)}>{tag.name}</RemovableChip>
        )))} />
      {locked && <p className="admin-notice">{t.protectedArticle}</p>}
      {errorOf('thumbnailId') && <p className="field-error" role="alert">{errorOf('thumbnailId')}</p>}
      <MarkdownEditor t={t} locale={locale} text={form.body} onChange={(body) => setText((now) => ({ ...now, body }))} onSave={() => void save()}
        onClose={() => onClose(article)} readOnly={locked} error={errorOf('body')} maxLength={ARTICLE_LIMITS.body.max} maxImageBytes={maxImageBytes}
        pinned={pinned} onPin={onPin} />
      {choosingThumbnail && (
        <ThumbnailDialog t={t} locale={locale} value={thumbnail} text={form.body} maxImageBytes={maxImageBytes} onChange={setThumbnail} onClose={() => setChoosingThumbnail(false)} />
      )}
      {unsaved.dialog}
    </section>
  );
}
