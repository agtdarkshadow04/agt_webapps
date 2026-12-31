import { useEffect, useMemo, useState } from 'react';
import { errorText } from '@agt/core/lib/errors';
import { formatTranslation } from '@agt/core/lib/translations';
import { ActionBar } from '@agt/core/ui/ActionBar';
import { ActiveFilters, FiltersButton, FiltersDialog } from '@agt/core/ui/Filters';
import { FormField } from '@agt/core/ui/FormField';
import { ShieldCheckIcon } from '@agt/core/ui/Icons';
import { QuietLink } from '@agt/core/ui/QuietButton';
import { SearchField } from '@agt/core/ui/SearchField';
import { TitleBar } from '@agt/core/ui/TitleBar';
import { dayOf, monthOf } from '../lib/calendar';
import { EVERY_EVENT, FILTER_KEYS, WHEN, filterEvents, valuesOf } from '../lib/eventSearch';
import type { EventFilters } from '../lib/eventSearch';
import type { EventSummary } from '../lib/events';
import { viewHref } from '../lib/pages';
import type { Translations } from '../translations';
import { Month } from './Month';

const FILTER_NAMES = { type: 'eventType', civilization: 'host', galaxy: 'galaxy', when: 'dateContext' } as const;
const whenName = (t: Translations, when: string) => (when === 'next30' ? t.next30Days : t.upcomingOnly);

interface CalendarPageProps {
  t: Translations;
  locale: string;
  timeZone: { label: string; offsetMinutes: number };
  /** Null for the current month. */
  month: string | null;
  filters: EventFilters;
  /** Every published event; null while they load. */
  events: EventSummary[] | null;
  failure: unknown;
  onMonth: (month: string | null) => void;
  onFilters: (filters: EventFilters) => void;
  onOpen: (id: string) => void;
  /** How many events wait for the reader's review; null for whoever does not review. */
  toReview: number | null;
  onModeration: () => void;
  pinned: boolean;
  onPin: (pinned: boolean) => void;
}

/** The front page: a month of events, with a search and filters that hold for every month. */
export function CalendarPage({ t, locale, timeZone, month, filters, events, failure, onMonth, onFilters, onOpen, toReview, onModeration, pinned, onPin }: CalendarPageProps) {
  const [words, setWords] = useState(filters.q);
  const [filtering, setFiltering] = useState(false);
  useEffect(() => setWords(filters.q), [filters.q]);
  const { offsetMinutes } = timeZone;
  const found = useMemo(() => events && filterEvents(events, filters, Date.now(), offsetMinutes), [events, filters, offsetMinutes]);

  const change = (change: Partial<EventFilters>) => onFilters({ ...filters, q: words.trim(), ...change });
  const active = FILTER_KEYS.filter((key) => filters[key] !== '').map((key) => ({
    key, name: t[FILTER_NAMES[key]], value: key === 'when' ? whenName(t, filters.when) : filters[key], onRemove: () => change({ [key]: '' }),
  }));
  return (
    <section aria-labelledby="calendar-title">
      <TitleBar id="calendar-title" title={t.pageHeading} />
      <p className="home-intro">{t.pageIntro}</p>
      <ActionBar t={t} label={t.listActions} pinned={pinned} onPin={onPin}>
        <SearchField label={t.searchEvents} words={words} onWords={setWords} onSearch={() => change({})} />
        {toReview !== null && (
          <QuietLink icon={<ShieldCheckIcon />} label={toReview ? formatTranslation(t.countedLink, { label: t.moderation, count: toReview }) : t.moderation}
            count={toReview} href={viewHref({ kind: 'moderation' })} onNavigate={onModeration} />
        )}
        <FiltersButton t={t} count={active.length} open={filtering} onOpen={() => setFiltering(true)} />
        <ActiveFilters t={t} filters={active} />
      </ActionBar>
      {failure !== null && <p className="error-note" role="alert">{errorText(failure, t)}</p>}
      {!events && failure === null && <p className="loading-note" role="status">{t.loading}</p>}
      <Month t={t} locale={locale} timeZone={timeZone} month={month ?? monthOf(dayOf(Date.now(), offsetMinutes))} onMonth={onMonth} events={found} onOpen={onOpen} />
      {filtering && (
        <EventFiltersDialog t={t} filters={filters} events={events ?? []} onClose={() => setFiltering(false)}
          onApply={({ q: _was, ...chosen }) => { setFiltering(false); change(chosen); }} />
      )}
    </section>
  );
}

interface EventFiltersDialogProps {
  t: Translations;
  filters: EventFilters;
  events: EventSummary[];
  onApply: (filters: EventFilters) => void;
  onClose: () => void;
}

function EventFiltersDialog({ t, filters, events, onApply, onClose }: EventFiltersDialogProps) {
  const [draft, setDraft] = useState(filters);
  return (
    <FiltersDialog t={t} onClear={() => setDraft({ ...EVERY_EVENT, q: draft.q })} onApply={() => onApply(draft)} onClose={onClose}>
      <div className="filters-grid">
        {FILTER_KEYS.map((key) => {
          const values = key === 'when' ? [...WHEN] : valuesOf(events, key);
          // An address can name what no event has any more.
          if (filters[key] && !values.some((value) => value === filters[key])) values.unshift(filters[key]);
          return (
            <FormField key={key} label={t[FILTER_NAMES[key]]}>
              {(control) => (
                <select {...control} value={draft[key]} onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}>
                  <option value="">{t.filterAny}</option>
                  {values.map((value) => <option key={value} value={value}>{key === 'when' ? whenName(t, value) : value}</option>)}
                </select>
              )}
            </FormField>
          );
        })}
      </div>
    </FiltersDialog>
  );
}
