import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { formatTranslation } from '@agt/core/lib/translations';
import { errorMessage } from '@agt/core/ui/admin/context';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { listCategoryUses, saveCategoryUses } from '../lib/adminApi';
import type { CategoryUse } from '../lib/categories';
import { SeasonsSection } from './SeasonsSection';
import { useApp } from './useApp';

/** What the Daily Challenge and ranked runs draw from. */
function CategoriesSection() {
  const admin = useApp();
  const { t, pt } = admin;
  const [items, setItems] = useState<CategoryUse[] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const notices = usePageNotices();

  useEffect(() => {
    const controller = new AbortController();
    listCategoryUses(controller.signal).then(setItems, (error: unknown) => { if (!controller.signal.aborted) setFailure(error); });
    return () => controller.abort();
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!items || busy) return;
    setBusy(true);
    notices.clear();
    try {
      setItems(await saveCategoryUses(items));
      notices.show('success', t.saved);
    } catch (error) {
      notices.show('error', errorMessage(error, admin));
    }
    setBusy(false);
  }

  const change = (id: string, use: 'daily' | 'ranked', on: boolean) => setItems((now) => now && now.map((item) => (item.id === id ? { ...item, [use]: on } : item)));
  return (
    <section className="admin-panel" aria-labelledby="game-categories-title">
      <h2 id="game-categories-title">{t.categories}</h2>
      <p>{t.gameCategoriesIntro}</p>
      {failure !== null && <p className="error-note" role="alert">{errorMessage(failure, admin)}</p>}
      {!items && failure === null && <p className="loading-note" role="status">{t.loading}</p>}
      {items?.length === 0 && <p className="empty-note">{pt.noCategories}</p>}
      {items && items.length > 0 && (
        <form className="form-stack" onSubmit={(event) => void save(event)}>
          <div className="member-list">
            {items.map(({ id, name, daily, ranked, dailyQuestions, rankedQuestions }) => (
              <div key={id} className="member-row" role="group" aria-label={name}>
                <strong className="member-summary">{name}</strong>
                <label className="checkbox-field">
                  <input type="checkbox" checked={daily} onChange={(input) => change(id, 'daily', input.target.checked)} />
                  {`${pt.daily} · ${formatTranslation(t.questionCount, { count: String(dailyQuestions) })}`}
                </label>
                <label className="checkbox-field">
                  <input type="checkbox" checked={ranked} onChange={(input) => change(id, 'ranked', input.target.checked)} />
                  {`${pt.ranked} · ${formatTranslation(t.questionCount, { count: String(rankedQuestions) })}`}
                </label>
              </div>
            ))}
          </div>
          <div className="form-actions">
            <button type="submit" className="button button-primary" disabled={busy}>{t.saveMember}</button>
          </div>
        </form>
      )}
    </section>
  );
}

/** The Ranked and daily tab. Their settings are in the Settings tab. */
export function GamePanel() {
  return (
    <div className="admin-stack">
      <CategoriesSection />
      <SeasonsSection />
    </div>
  );
}
