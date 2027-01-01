import { useEffect, useState } from 'react';
import { errorText } from '@agt/core/lib/errors';
import { formatTranslation } from '@agt/core/lib/translations';
import { ActionBar } from '@agt/core/ui/ActionBar';
import { Card, CardList } from '@agt/core/ui/Cards';
import { SlidersIcon } from '@agt/core/ui/Icons';
import { QuietButton } from '@agt/core/ui/QuietButton';
import { SearchField } from '@agt/core/ui/SearchField';
import { TitleBar } from '@agt/core/ui/TitleBar';
import type { PublicCategory } from '../lib/api';
import { filterCategories } from '../lib/categoryFilter';
import { formatNumber } from '../lib/format';
import { categoryHref } from '../lib/pages';
import type { Translations } from '../translations';
import { useBestScores } from './useBestScores';

interface CategoriesPageProps {
  t: Translations;
  locale: string;
  /** Whether a member is signed in, whose best results the cards show. */
  signedIn: boolean;
  /** Null while they load. */
  categories: PublicCategory[] | null;
  failure: unknown;
  /** The words that the address searches for. */
  q: string;
  onSearch: (q: string) => void;
  onOpen: (category: PublicCategory) => void;
  /** For Moderators: opens the dialog that manages them. */
  onManage: (() => void) | null;
  pinned: boolean;
  onPin: (pinned: boolean) => void;
}

/** The categories, found as the reader types: they are all here already. */
export function CategoriesPage({ t, locale, signedIn, categories, failure, q, onSearch, onOpen, onManage, pinned, onPin }: CategoriesPageProps) {
  const [words, setWords] = useState(q);
  useEffect(() => setWords(q), [q]);
  const best = useBestScores(t, locale, signedIn);
  const found = categories && filterCategories(categories, words);
  return (
    <section aria-labelledby="categories-title">
      <TitleBar id="categories-title" title={t.chooseCategory} />
      <ActionBar t={t} label={t.listActions} pinned={pinned} onPin={onPin}>
        <SearchField label={t.findCategory} words={words} onWords={setWords} onSearch={() => onSearch(words.trim())} />
        {onManage && <QuietButton icon={<SlidersIcon />} label={t.manageCategories} aria-haspopup="dialog" onClick={onManage} />}
      </ActionBar>
      {failure !== null && <p className="error-note" role="alert">{errorText(failure, t)}</p>}
      {!categories && failure === null && <p className="loading-note" role="status">{t.loading}</p>}
      <div role="status">
        {categories && !found?.length && <p>{words.trim() ? formatTranslation(t.noCategoryFound, { query: words.trim() }) : t.noCategories}</p>}
      </div>
      <CardList>
        {found?.map((category) => (
          <Card key={category.id} title={category.name} href={categoryHref(category.shortName)} onOpen={() => onOpen(category)} image={category.cover?.url}
            facts={(
              <>
                {category.questionCount ? formatTranslation(t.questionsAvailable, { count: formatNumber(category.questionCount, locale) }) : t.noQuestionsYet}
                {best(category.id) && <><br />{best(category.id)}</>}
              </>
            )}>
            <p lang="en">{category.description}</p>
          </Card>
        ))}
      </CardList>
    </section>
  );
}
