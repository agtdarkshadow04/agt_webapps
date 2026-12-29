import { ProposedChange } from '@agt/core/ui/Review';
import type { ManagedArticle, RevisionContent } from '../lib/articles';
import { changedFields } from '../lib/diff';
import type { Translations } from '../translations';

/** A proposed edit next to the published article. */
export function RevisionDiff({ article, proposed, translations: t, headingLevel = 3 }: {
  article: ManagedArticle;
  proposed: RevisionContent;
  translations: Translations;
  /** One below the card's title: 3 under the member pages' `h2` cards, 4 under the Admin tab's `h3` cards. */
  headingLevel?: 3 | 4;
}) {
  const published: RevisionContent = { title: article.title, summary: article.summary, body: article.body, location: article.location };
  const label: Record<keyof RevisionContent, string> = { title: t.fieldTitle, summary: t.fieldSummary, body: t.fieldBody, location: t.columnLocation };
  return (
    <ProposedChange t={t} headingLevel={headingLevel}
      fields={changedFields(published, proposed).map((key) => ({ key, label: label[key], before: published[key], after: proposed[key] }))} />
  );
}
