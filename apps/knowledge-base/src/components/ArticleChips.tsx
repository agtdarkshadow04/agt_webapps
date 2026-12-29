import { Chip, SecurityLevelChip } from '@agt/core/ui/Chip';
import { CheckIcon, LockIcon, PinIcon } from '@agt/core/ui/Icons';
import type { ArticleListItem } from '../lib/articles';
import type { Translations } from '../translations';

type State = Pick<ArticleListItem, 'securityLevel' | 'pinned' | 'protected' | 'verified'>;

/** Who may read an article, and what Moderators have set. */
export function ArticleChips({ t, article }: { t: Translations; article: State }) {
  return (
    <>
      <SecurityLevelChip t={t} level={article.securityLevel} />
      {article.verified && <Chip tone="success" icon={<CheckIcon />}>{t.verified}</Chip>}
      {article.pinned && <Chip tone="info" icon={<PinIcon />}>{t.pinned}</Chip>}
      {article.protected && <Chip tone="warning" icon={<LockIcon />}>{t.protected}</Chip>}
    </>
  );
}
