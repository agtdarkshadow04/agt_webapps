import { useEffect, useState } from 'react';
import { ApiError } from '@agt/core/lib/client';
import { errorText, fieldErrorText } from '@agt/core/lib/errors';
import type { FieldError } from '@agt/core/lib/errors';
import { SECURITY_LEVELS } from '@agt/core/lib/members';
import type { MemberSession, SecurityLevel } from '@agt/core/lib/members';
import { FormField } from '@agt/core/ui/FormField';
import { TextField } from '@agt/core/ui/TextField';
import { TitleBar } from '@agt/core/ui/TitleBar';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { MarkdownEditor } from '@agt/markdown-editor/ui/MarkdownEditor';
import { getArticle, saveArticle } from '../lib/articleApi';
import { ARTICLE_LIMITS, articleErrors, canEdit } from '../lib/articles';
import type { Article, ArticleInput } from '../lib/articles';
import type { Translations } from '../translations';
import { MissingArticle } from './MissingArticle';

interface WritePageProps {
  t: Translations;
  locale: string;
  member: MemberSession;
  /** `articles.defaultLevel`. */
  newLevel: SecurityLevel;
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

/** Writing an article: its title and level in the title bar, and the suite's Markdown editor for its text. */
export function WritePage({ t, locale, member, newLevel, id, maxImageBytes, pinned, onPin, onCreated, onClose, onHome }: WritePageProps) {
  /** The article as last saved. Its version tells the server what this page changes. */
  const [article, setArticle] = useState<Article | null>(null);
  const [text, setText] = useState({ title: '', body: '' });
  /** Null until the writer chooses one: then it is the usual level of a new article. */
  const [level, setLevel] = useState<SecurityLevel | null>(null);
  const [loading, setLoading] = useState(id !== null);
  const [failure, setFailure] = useState<unknown>(null);
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [saving, setSaving] = useState(false);
  const notices = usePageNotices();

  useEffect(() => {
    if (id === null) return undefined;
    const controller = new AbortController();
    getArticle(id, controller.signal)
      .then((loaded) => { setArticle(loaded); setText({ title: loaded.title, body: loaded.body }); setLevel(loaded.securityLevel); setLoading(false); })
      .catch((error: unknown) => { if (!controller.signal.aborted) setFailure(error); });
    return () => controller.abort();
    // Only once: after the first save of a new article, the page goes on with what it has.
  }, []);

  const form: ArticleInput = { ...text, securityLevel: level ?? (Math.min(newLevel, member.securityLevel) as SecurityLevel) };
  const locked = article !== null && !canEdit(member, article);
  const labels: Record<string, string> = { title: t.fieldTitle, body: t.fieldBody, securityLevel: t.accountSecurityLevel };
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
      if (error instanceof ApiError && error.fields?.length) setErrors(error.fields);
      else notices.show('error', errorText(error, t));
    } finally {
      setSaving(false);
    }
  }

  if (failure instanceof ApiError && failure.status === 404) return <MissingArticle t={t} onHome={onHome} />;
  if (failure !== null) return <p className="error-note" role="alert">{errorText(failure, t)}</p>;
  if (loading) return <p className="loading-note" role="status">{t.loading}</p>;

  // The server trims the title.
  const dirty = form.title.trim() !== (article?.title ?? '') || form.body !== (article?.body ?? '')
    || (article !== null && form.securityLevel !== article.securityLevel);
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
          </>
        )} />
      {locked && <p className="admin-notice">{t.protectedArticle}</p>}
      <MarkdownEditor t={t} locale={locale} text={form.body} onChange={(body) => setText((now) => ({ ...now, body }))} onSave={() => void save()}
        onClose={() => onClose(article)} dirty={dirty} readOnly={locked} error={errorOf('body')} maxLength={ARTICLE_LIMITS.body.max} maxImageBytes={maxImageBytes}
        pinned={pinned} onPin={onPin} />
    </section>
  );
}
