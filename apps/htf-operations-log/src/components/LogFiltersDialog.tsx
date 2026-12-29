import { useEffect, useId, useState } from 'react';
import { fieldErrorText } from '@agt/core/lib/errors';
import type { FieldError } from '@agt/core/lib/errors';
import { FiltersDialog } from '@agt/core/ui/Filters';
import { FormField } from '@agt/core/ui/FormField';
import { TextField } from '@agt/core/ui/TextField';
import { getLogNames } from '../lib/logApi';
import { EVENT_TYPES, GALAXIES, SIGNIFICANCES } from '../lib/logFields';
import { EVERY_LOG, MAX_NAME, STATUS_FILTERS, activeFilters, checkFilters } from '../lib/logSearch';
import type { FilterKey, LogFilters } from '../lib/logSearch';
import type { LogNames } from '../lib/logs';
import type { LogStatus } from '../lib/logRules';
import { formatLogDate } from '../lib/logView';
import { getManagedLogNames } from '../lib/writingApi';
import type { Translations } from '../translations';

const statusName = (t: Translations, status: string) => (status === 'any' ? t.anyStatus : t[`status.${status as LogStatus}`]);

/** Each active filter in words: what it is about, and what it lets through. */
export function describeFilters(t: Translations, locale: string, filters: LogFilters) {
  return activeFilters(filters).map((key) => {
    const value = filters[key];
    if (key === 'eventType' || key === 'significance') return { key, name: t[key], value: t[`${key}.${value}` as keyof Translations] };
    if (key === 'status') return { key, name: t.status, value: statusName(t, value) };
    if (key === 'author') return { key, name: t.author, value: t.authorMe };
    return { key, name: t[key as Exclude<FilterKey, 'q'>], value: key === 'from' || key === 'to' ? formatLogDate(value, locale) : value };
  });
}

interface LogFiltersDialogProps {
  t: Translations;
  filters: LogFilters;
  /** Members also filter by status and find their own logs. */
  isMember: boolean;
  onApply: (filters: LogFilters) => void;
  onClose: () => void;
}

/** The filters of the archive. The places and names in the logs that the reader may see are suggested. */
export function LogFiltersDialog({ t, filters, isMember, onApply, onClose }: LogFiltersDialogProps) {
  const [draft, setDraft] = useState(filters);
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [names, setNames] = useState<LogNames | null>(null);
  const id = useId();

  useEffect(() => {
    const controller = new AbortController();
    // Without suggestions, the fields still work.
    (isMember ? getManagedLogNames : getLogNames)(controller.signal).then(setNames).catch(() => {});
    return () => controller.abort();
  }, [isMember]);

  function apply() {
    // The published logs without an author are the archive itself, and every log of an author needs no status.
    const checked = checkFilters({ ...draft, status: draft.status === (draft.author ? 'any' : 'published') ? '' : draft.status });
    if (checked.errors.length === 0) onApply(checked.filters);
    else setErrors(checked.errors);
  }

  const errorOf = (key: Exclude<FilterKey, 'q'>) => {
    const error = errors.find(({ field }) => field === key);
    return error && fieldErrorText(error, t[key], t);
  };
  const choice = (key: 'significance' | 'eventType', values: readonly string[]) => (
    <FormField label={t[key]} error={errorOf(key)}>
      {(control) => (
        <select {...control} value={draft[key]} onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}>
          <option value="">{t.filterAny}</option>
          {values.map((value) => <option key={value} value={value}>{t[`${key}.${value}` as keyof Translations]}</option>)}
        </select>
      )}
    </FormField>
  );
  const text = (key: Exclude<FilterKey, 'q' | 'significance' | 'eventType' | 'status' | 'author'>, more: { suggestions?: readonly string[]; type?: 'date'; help?: string }) => (
    <div>
      <TextField label={t[key]} type={more.type} help={more.help} error={errorOf(key)} value={draft[key]} maxLength={more.type ? undefined : MAX_NAME}
        list={more.suggestions && `${id}-${key}`} autoComplete="off" onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} />
      {more.suggestions && <datalist id={`${id}-${key}`}>{more.suggestions.map((value) => <option key={value} value={value} />)}</datalist>}
    </div>
  );
  return (
    <FiltersDialog t={t} onClear={() => { setDraft({ ...EVERY_LOG, q: draft.q }); setErrors([]); }} onApply={apply} onClose={onClose}>
      {isMember && (
        <div className="filters-grid">
          <FormField label={t.author} error={errorOf('author')}>
            {(control) => (
              <select {...control} value={draft.author} onChange={(event) => setDraft({ ...draft, author: event.target.value })}>
                <option value="">{t.filterAny}</option>
                <option value="me">{t.authorMe}</option>
              </select>
            )}
          </FormField>
          <FormField label={t.status} error={errorOf('status')}>
            {(control) => (
              <select {...control} value={draft.status || (draft.author ? 'any' : 'published')} onChange={(event) => setDraft({ ...draft, status: event.target.value })}>
                {STATUS_FILTERS.map((status) => <option key={status} value={status}>{statusName(t, status)}</option>)}
              </select>
            )}
          </FormField>
        </div>
      )}
      <div className="filters-grid">
        {choice('eventType', EVENT_TYPES)}
        {choice('significance', SIGNIFICANCES)}
        {text('traveller', { suggestions: names?.travellers ?? [], help: t.travellerHelp })}
        {text('civilization', { suggestions: names?.civilizations ?? [] })}
        {text('galaxy', { suggestions: GALAXIES })}
        {text('region', { suggestions: names?.regions ?? [] })}
        {text('system', { suggestions: names?.systems ?? [] })}
      </div>
      <div className="filters-grid">
        {text('from', { type: 'date' })}
        {text('to', { type: 'date' })}
      </div>
    </FiltersDialog>
  );
}
