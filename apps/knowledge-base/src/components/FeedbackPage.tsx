import { useEffect, useState } from 'react';
import { errorText } from '@agt/core/lib/errors';
import { NavLink } from '@agt/core/ui/NavLink';
import { TitleBar } from '@agt/core/ui/TitleBar';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { listFeedback, withNextPage } from '../lib/feedback';
import type { FeedbackPage as Page } from '../lib/feedback';
import { articleHref } from '../lib/pages';
import type { Translations } from '../translations';

/** What members answered to "Was this helpful?", for Moderators: the articles with the most No first. */
export function FeedbackPage({ t, locale, onOpen }: { t: Translations; locale: string; onOpen: (id: string) => void }) {
  const [page, setPage] = useState<Page | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);
  const notices = usePageNotices();

  useEffect(() => {
    const controller = new AbortController();
    listFeedback(null, controller.signal).then(setPage)
      .catch((error: unknown) => { if (!controller.signal.aborted) setFailure(error); });
    return () => controller.abort();
  }, []);

  async function loadMore(shown: Page) {
    setLoading(true);
    notices.clear();
    try {
      setPage(withNextPage(shown, await listFeedback(shown.nextCursor)));
    } catch (error) {
      notices.show('error', errorText(error, t));
    } finally {
      setLoading(false);
    }
  }

  const number = new Intl.NumberFormat(locale);
  return (
    <section aria-labelledby="feedback-title">
      <TitleBar id="feedback-title" title={t.feedback} />
      <p className="home-intro">{t.feedbackHelp}</p>
      {failure !== null && <p className="error-note" role="alert">{errorText(failure, t)}</p>}
      {!page && failure === null && <p className="loading-note" role="status">{t.loading}</p>}
      {page?.items.length === 0 && <p>{t.noFeedback}</p>}
      {page && page.items.length > 0 && (
        <table className="feedback-table" aria-labelledby="feedback-title">
          <thead><tr><th scope="col">{t.article}</th><th scope="col">{t.yes}</th><th scope="col">{t.no}</th></tr></thead>
          <tbody>
            {page.items.map(({ id, title, yes, no }) => (
              <tr key={id}>
                <th scope="row"><NavLink href={articleHref(id)} onNavigate={() => onOpen(id)}>{title}</NavLink></th>
                <td>{number.format(yes)}</td>
                <td>{number.format(no)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {page?.nextCursor && (
        <button type="button" className="button button-secondary" disabled={loading} onClick={() => void loadMore(page)}>{t.loadMore}</button>
      )}
    </section>
  );
}
