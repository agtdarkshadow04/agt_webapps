import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { apiRequest } from '@agt/core/lib/client';
import { formatTimestamp } from '@agt/core/lib/datetime';
import { SECURITY_LEVELS } from '@agt/core/lib/members';
import { SEARCH_LIMITS } from '@agt/core/lib/search';
import { formatTranslation } from '@agt/core/lib/translations';
import { FilterField } from '@agt/core/ui/admin/LogShared';
import { errorMessage } from '@agt/core/ui/admin/context';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { ArticleChips } from '../components/ArticleChips';
import { FLAG_FILTERS } from '../lib/articleList';
import type { InventoryPage, Statistics } from '../lib/articleList';
import { useAdmin } from './context';

const NO_FILTERS = { q: '', level: '', pinned: '', protected: '', verified: '' };

function listInventory(filters: typeof NO_FILTERS, cursor: string | null, signal?: AbortSignal) {
  const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value.trim() !== ''));
  params.set('limit', '50');
  if (cursor) params.set('cursor', cursor);
  return apiRequest<InventoryPage>(`/api/admin/articles?${params}`, { signal });
}

/** How much there is, and every article at every security level. */
export function DataPanel() {
  const { t, pt, locale, timeZoneOffset } = useAdmin();
  const [statistics, setStatistics] = useState<Statistics | null>(null);
  const [draft, setDraft] = useState(NO_FILTERS);
  /** Those of the page that is shown, which its next page needs too. */
  const [filters, setFilters] = useState(NO_FILTERS);
  const [page, setPage] = useState<InventoryPage | null>(null);
  const [loading, setLoading] = useState(false);
  const notices = usePageNotices();
  const failed = useCallback((error: unknown) => notices.show('error', errorMessage(error, { t, pt })), [t, pt]);

  useEffect(() => {
    const controller = new AbortController();
    const caught = (error: unknown) => { if (!controller.signal.aborted) failed(error); };
    apiRequest<Statistics>('/api/admin/statistics', { signal: controller.signal }).then(setStatistics).catch(caught);
    return () => controller.abort();
  }, [failed]);

  useEffect(() => {
    const controller = new AbortController();
    listInventory(filters, null, controller.signal).then(setPage).catch((error: unknown) => { if (!controller.signal.aborted) failed(error); });
    return () => controller.abort();
  }, [filters, failed]);

  async function loadMore(shown: InventoryPage) {
    setLoading(true);
    notices.clear();
    try {
      const next = await listInventory(filters, shown.nextCursor);
      // Unless the Admin has filtered meanwhile.
      setPage((now) => (now === shown ? { ...next, items: [...shown.items, ...next.items] } : now));
    } catch (error) {
      failed(error);
    } finally {
      setLoading(false);
    }
  }

  const apply = (event: FormEvent) => {
    event.preventDefault();
    notices.clear();
    setFilters({ ...draft });
  };
  const number = new Intl.NumberFormat(locale);
  const choice = (name: Exclude<keyof typeof NO_FILTERS, 'q'>, label: string, options: { value: string; label: string }[]) => (
    <FilterField key={name} label={label}>
      <select value={draft[name]} onChange={(event) => setDraft({ ...draft, [name]: event.target.value })}>
        <option value="">{t.allValues}</option>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </FilterField>
  );
  const levelName = (level: (typeof SECURITY_LEVELS)[number]) => `${level} · ${pt[`securityLevel.${level}`]}`;

  return (
    <div className="admin-stack">
      <section className="admin-panel" aria-labelledby="statistics-title">
        <h2 id="statistics-title">{t.statistics}</h2>
        {!statistics ? <p className="loading-note" role="status">{t.loading}</p> : (
          <>
            <div className="admin-stats">
              {[
                [t.backupArticles, statistics.articles], [pt.pinned, statistics.pinned], [pt.protected, statistics.protected],
                [pt.verified, statistics.verified], [pt.versions, statistics.versions], [t.backupTags, statistics.tags],
              ].map(([label, count]) => <div key={label}><strong>{number.format(Number(count))}</strong><span>{label}</span></div>)}
            </div>
            <h3>{t.articlesByLevel}</h3>
            <div className="admin-stats">
              {SECURITY_LEVELS.map((level) => <div key={level}><strong>{number.format(statistics.levels[level])}</strong><span>{levelName(level)}</span></div>)}
            </div>
          </>
        )}
      </section>
      <section className="admin-panel" aria-labelledby="inventory-title">
        <h2 id="inventory-title">{t.inventory}</h2>
        <p>{t.inventoryIntro}</p>
        <form className="admin-toolbar" role="search" aria-labelledby="inventory-title" onSubmit={apply}>
          <FilterField label={pt.searchArticles}>
            <input type="search" value={draft.q} maxLength={SEARCH_LIMITS.q} onChange={(event) => setDraft({ ...draft, q: event.target.value })} />
          </FilterField>
          {choice('level', pt.accountSecurityLevel, SECURITY_LEVELS.map((level) => ({ value: String(level), label: levelName(level) })))}
          {FLAG_FILTERS.map((flag) => choice(flag, pt[flag], [{ value: 'true', label: pt.yes }, { value: 'false', label: pt.no }]))}
          <button className="button button-primary" type="submit">{t.applyFilters}</button>
          <button className="button button-secondary" type="button" onClick={() => { notices.clear(); setDraft(NO_FILTERS); setFilters({ ...NO_FILTERS }); }}>{t.resetFilters}</button>
        </form>
        <p role="status">{page ? formatTranslation(pt.articleCount, { count: number.format(page.total) }) : t.loading}</p>
        {page && page.items.length > 0 && (
          <div className="admin-table-wrap" role="region" aria-labelledby="inventory-title" tabIndex={0}>
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">{pt.fieldTitle}</th>
                  <th scope="col">{pt.accountSecurityLevel}</th>
                  <th scope="col">{t.version}</th>
                  <th scope="col">{pt.updated}</th>
                </tr>
              </thead>
              <tbody>
                {page.items.map((article) => (
                  <tr key={article.id}>
                    <td>{article.title}</td>
                    <td><div className="chips inventory-chips"><ArticleChips t={pt} article={article} /></div></td>
                    <td>{number.format(article.version)}</td>
                    <td><time dateTime={article.updatedAt}>{formatTimestamp(article.updatedAt, locale, timeZoneOffset)}</time><br />{article.updatedBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {page?.nextCursor && (
          <div className="admin-toolbar">
            <button className="button button-secondary" type="button" disabled={loading} onClick={() => void loadMore(page)}>{pt.loadMore}</button>
          </div>
        )}
      </section>
    </div>
  );
}
