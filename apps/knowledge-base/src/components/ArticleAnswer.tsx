import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { errorText } from '@agt/core/lib/errors';
import { ThumbsDownIcon, ThumbsUpIcon } from '@agt/core/ui/Icons';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { getAnswer, setAnswer, withdrawAnswer } from '../lib/feedback';
import type { Answer } from '../lib/feedback';
import type { Translations } from '../translations';

/** "Was this helpful?" below an article, for members. The chosen answer, pressed again, is taken back. */
export function ArticleAnswer({ t, articleId }: { t: Translations; articleId: string }) {
  /** Undefined until it is loaded, null without one. */
  const [given, setGiven] = useState<Answer | null | undefined>(undefined);
  const [failure, setFailure] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  const notices = usePageNotices();

  useEffect(() => {
    const controller = new AbortController();
    getAnswer(articleId, controller.signal).then(setGiven)
      .catch((error: unknown) => { if (!controller.signal.aborted) setFailure(error); });
    return () => controller.abort();
  }, [articleId]);

  async function choose(answer: Answer) {
    // The buttons stay enabled meanwhile, so that they keep the focus.
    if (saving) return;
    setSaving(true);
    notices.clear();
    try {
      if (given === answer) {
        await withdrawAnswer(articleId);
        setGiven(null);
        notices.show('success', t.answerWithdrawn);
      } else {
        await setAnswer(articleId, answer);
        setGiven(answer);
        notices.show('success', t.answerSaved);
      }
    } catch (error) {
      notices.show('error', errorText(error, t));
    } finally {
      setSaving(false);
    }
  }

  const choice = (answer: Answer, icon: ReactNode) => (
    <button className="button button-secondary" type="button" aria-pressed={given === answer} aria-describedby="answer-help" disabled={given === undefined}
      onClick={() => void choose(answer)}>
      {icon} {t[answer]}
    </button>
  );
  return (
    <section className="article-answer" aria-labelledby="answer-question">
      <h2 id="answer-question">{t.wasHelpful}</h2>
      <div className="article-answer-choices">
        {choice('yes', <ThumbsUpIcon />)}
        {choice('no', <ThumbsDownIcon />)}
      </div>
      <p id="answer-help" className="field-help">{t.answerHelp}</p>
      {failure !== null && <p className="error-note" role="alert">{errorText(failure, t)}</p>}
    </section>
  );
}
