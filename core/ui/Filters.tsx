import type { ReactNode } from 'react';
import { formatTranslation } from '../lib/translations';
import type { CoreTranslations } from '../lib/translations';
import { RemovableChip } from './Chip';
import { Dialog } from './Dialog';
import { FilterIcon } from './Icons';
import { QuietButton } from './QuietButton';

const DIALOG = 'filters-dialog';

/** Opens the Filters dialog of a list, from its action bar. Says how many filters are active. */
export function FiltersButton({ t, count, open, onOpen }: { t: CoreTranslations; count: number; open: boolean; onOpen: () => void }) {
  return (
    <QuietButton icon={<FilterIcon />} label={count > 0 ? formatTranslation(t.filtersActive, { count }) : t.filtersButton} count={count}
      aria-haspopup="dialog" aria-expanded={open} aria-controls={DIALOG} onClick={onOpen} />
  );
}

interface FiltersDialogProps {
  t: CoreTranslations;
  /** The app's own fields. Those in a `filters-grid` share rows. */
  children: ReactNode;
  /** Empties the fields. The dialog stays open. */
  onClear: () => void;
  onApply: () => void;
  onClose: () => void;
}

/** The filters of a list. The list changes with Done, not with each choice. */
export function FiltersDialog({ t, children, onClear, onApply, onClose }: FiltersDialogProps) {
  return (
    <Dialog t={t} id={DIALOG} title={t.filtersHeading} icon={<FilterIcon />} size="small" onClose={onClose}>
      <form className="filters-form" noValidate onSubmit={(event) => { event.preventDefault(); onApply(); }}>
        {children}
        <div className="form-actions">
          <button className="button button-secondary" type="button" onClick={onClear}>{t.clearAllFilters}</button>
          <button className="button button-primary" type="submit">{t.applyFilters}</button>
        </div>
      </form>
    </Dialog>
  );
}

export interface ActiveFilter {
  key: string;
  /** What is filtered by, and for which value. */
  name: string;
  value: string;
  onRemove: () => void;
}

/** A chip for each active filter, with a button that removes it. */
export function ActiveFilters({ t, filters }: { t: CoreTranslations; filters: ActiveFilter[] }) {
  if (filters.length === 0) return null;
  return (
    <ul className="chips" aria-label={t.activeFilters}>
      {filters.map(({ key, name, value, onRemove }) => {
        const filter = formatTranslation(t.filterChip, { name, value });
        return <li key={key}><RemovableChip removeLabel={formatTranslation(t.removeFilter, { filter })} onRemove={onRemove}>{filter}</RemovableChip></li>;
      })}
    </ul>
  );
}
