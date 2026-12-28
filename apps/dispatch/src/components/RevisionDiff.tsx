import { TextDiff } from '@agt/core/ui/TextDiff';
import type { ManagedArticle, RevisionContent } from '../lib/articles';
import { changedFields } from '../lib/diff';
import type { Translations } from '../translations';

/** A proposed edit beside the published article (#8, plan §4): each changed field as a line diff. */
export function RevisionDiff({ article, proposed, translations: t, headingLevel = 3 }: {
  article: ManagedArticle;
  proposed: RevisionContent;
  translations: Translations;
  /** One below the card's title: 3 under the member pages' `h2` cards, 4 under the Admin tab's `h3` cards. */
  headingLevel?: 3 | 4;
}) {
  const Heading = headingLevel === 3 ? 'h3' : 'h4';
  const published: RevisionContent = { title: article.title, summary: article.summary, body: article.body, location: article.location };
  const fields = changedFields(published, proposed);
  const label: Record<keyof RevisionContent, string> = { title: t.fieldTitle, summary: t.fieldSummary, body: t.fieldBody, location: t.columnLocation };
  if (fields.length === 0) return <p className="field-help">{t.revisionNoChanges}</p>;
  return (
    <div className="revision-diff">
      <p className="field-help">{t.diffLegend}</p>
      {fields.map((field) => (
        <section key={field} className="revision-field">
          <Heading>{label[field]}</Heading>
          <TextDiff t={t} before={published[field]} after={proposed[field]} />
        </section>
      ))}
    </div>
  );
}
