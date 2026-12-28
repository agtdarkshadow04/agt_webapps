import { Dialog } from '@agt/core/ui/Dialog';
import type { ListFilters } from '../lib/articleList';
import type { Translations } from '../translations';
import { ChartIcon } from '@agt/core/ui/Icons';
import { StatsPanel } from './StatsPanel';

interface StatsDialogProps {
  readerKey: string;
  translations: Translations;
  locale: string;
  /** Opens a search; the dialog closes first. */
  onSearch: (filters: ListFilters) => void;
  onOpenAuthor: (id: string) => void;
  /** Whether the reader's list has a Status filter: their links then ask for Published, which is what the counts count. */
  publishedOnly: boolean;
  onClose: () => void;
}

/** The Statistics dialog (#55, plan §15.2; A11Y-2): the former Statistics page. A count's link closes it and opens the articles it counts. */
export function StatsDialog({ onClose, ...panel }: StatsDialogProps) {
  const t = panel.translations;
  return (
    <Dialog t={t} id="stats-dialog" title={t.statsHeading} icon={<ChartIcon />} onClose={onClose}>
      <StatsPanel {...panel} />
    </Dialog>
  );
}
