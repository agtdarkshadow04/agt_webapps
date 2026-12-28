import { useState } from 'react';
import { SECURITY_LEVELS } from '@agt/core/lib/members';
import type { SecurityLevel } from '@agt/core/lib/members';
import { FiltersDialog } from '@agt/core/ui/Filters';
import { FormField } from '@agt/core/ui/FormField';
import { FLAG_FILTERS, NO_FILTERS, activeFilters } from '../lib/articleList';
import type { ListFilters } from '../lib/articleList';
import type { Tag } from '../lib/tags';
import type { Translations } from '../translations';

/** Each active filter in words: what it is about, and what it lets through. */
export function describeFilters(t: Translations, filters: ListFilters, tags: Tag[] | null) {
  return activeFilters(filters).map((key) => {
    if (key === 'tag') return { key, name: t.tag, value: tags?.find(({ id }) => id === filters.tag)?.name ?? t.unknownTag };
    if (key === 'level') return { key, name: t.accountSecurityLevel, value: t[`securityLevel.${filters.level!}`] };
    return { key, name: t[key], value: filters[key] ? t.yes : t.no };
  });
}

interface ListFiltersDialogProps {
  t: Translations;
  filters: ListFilters;
  tags: Tag[] | null;
  /** The reader's own level: there is nothing above it to choose. */
  maxLevel: SecurityLevel;
  onApply: (filters: ListFilters) => void;
  onClose: () => void;
}

export function ListFiltersDialog({ t, filters, tags, maxLevel, onApply, onClose }: ListFiltersDialogProps) {
  const [draft, setDraft] = useState<ListFilters>(() => ({
    tag: filters.tag, level: filters.level, pinned: filters.pinned, protected: filters.protected, verified: filters.verified,
  }));
  const field = (name: keyof ListFilters, label: string, choices: { value: string; label: string }[], read: (value: string) => ListFilters[typeof name]) => (
    <FormField key={name} label={label}>
      {(control) => (
        <select {...control} value={String(draft[name] ?? '')}
          onChange={(event) => setDraft({ ...draft, [name]: event.target.value === '' ? null : read(event.target.value) })}>
          <option value="">{t.filterAny}</option>
          {choices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
        </select>
      )}
    </FormField>
  );
  const tagChoices = (tags ?? []).map(({ id, name }) => ({ value: id, label: name }));
  // An address can name a tag that has been deleted.
  if (draft.tag !== null && !tagChoices.some(({ value }) => value === draft.tag)) tagChoices.push({ value: draft.tag, label: t.unknownTag });
  return (
    <FiltersDialog t={t} onClear={() => setDraft(NO_FILTERS)} onApply={() => onApply(draft)} onClose={onClose}>
      <div className="filters-grid">
        {field('tag', t.tag, tagChoices, (value) => value)}
        {maxLevel > 0 && field('level', t.accountSecurityLevel, SECURITY_LEVELS.filter((level) => level <= maxLevel)
          .map((level) => ({ value: String(level), label: `${level} · ${t[`securityLevel.${level}`]}` })), (value) => Number(value) as SecurityLevel)}
        {FLAG_FILTERS.map((flag) => field(flag, t[flag], [{ value: 'true', label: t.yes }, { value: 'false', label: t.no }], (value) => value === 'true'))}
      </div>
    </FiltersDialog>
  );
}
