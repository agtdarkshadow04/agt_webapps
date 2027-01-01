import { useEffect, useState } from 'react';
import { errorText } from '@agt/core/lib/errors';
import { formatTranslation } from '@agt/core/lib/translations';
import { ActionBar } from '@agt/core/ui/ActionBar';
import { Card, CardList } from '@agt/core/ui/Cards';
import { SearchField } from '@agt/core/ui/SearchField';
import { TitleBar } from '@agt/core/ui/TitleBar';
import type { PublicCategory } from '../lib/api';
import { filterCategories } from '../lib/categoryFilter';
import { formatNumber } from '../lib/format';
import { categoryHref } from '../lib/pages';
import type { Translations } from '../translations';

interface HomePageProps {
  t: Translations;
  locale: string;
  /** Null while they load. */
  categories: PublicCategory[] | null;
  failure: unknown;
  /** The words that the address searches for. */
  q: string;
  onSearch: (q: string) => void;
  onOpen: (category: PublicCategory) => void;
  pinned: boolean;
  onPin: (pinned: boolean) => void;
}

/** The categories, found as the reader types: they are all here already. */
export function HomePage({ t, locale, categories, failure, q, onSearch, onOpen, pinned, onPin }: HomePageProps) {
  const [words, setWords] = useState(q);
  useEffect(() => setWords(q), [q]);
  const found = categories && filterCategories(categories, words);
  return (
    <section aria-labelledby="home-title">
      <TitleBar id="home-title" title={t.chooseCategory} />
      <p className="home-intro">{t.homeIntro}</p>
      <ActionBar t={t} label={t.listActions} pinned={pinned} onPin={onPin}>
        <SearchField label={t.findCategory} words={words} onWords={setWords} onSearch={() => onSearch(words.trim())} />
      </ActionBar>
      {failure !== null && <p className="error-note" role="alert">{errorText(failure, t)}</p>}
      {!categories && failure === null && <p className="loading-note" role="status">{t.loading}</p>}
      <div role="status">
        {categories && !found?.length && <p>{words.trim() ? formatTranslation(t.noCategoryFound, { query: words.trim() }) : t.noCategories}</p>}
      </div>
      <CardList>
        {found?.map((category) => (
          <Card key={category.id} title={category.name} href={categoryHref(category.shortName)} onOpen={() => onOpen(category)} image={category.cover?.url}
            facts={category.questionCount ? formatTranslation(t.questionsAvailable, { count: formatNumber(category.questionCount, locale) }) : t.noQuestionsYet}>
            <p lang="en">{category.description}</p>
          </Card>
        ))}
      </CardList>
    </section>
  );
}
