import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { apiRequest } from '@agt/core/lib/client';
import { withAdminImages } from '@agt/core/lib/imageApi';
import { formatTranslation } from '@agt/core/lib/translations';
import { ActionBar } from '@agt/core/ui/ActionBar';
import { errorMessage, useAdmin } from '@agt/core/ui/admin/context';
import { Chip } from '@agt/core/ui/Chip';
import { Markdown, SafeImage } from '@agt/core/ui/Markdown';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { EventDetails, EventLinks } from '../components/EventDetails';
import { StatusChip, useEventActions } from '../components/EventReview';
import { SubmitPage } from '../components/SubmitPage';
import { listAdminEvents } from '../lib/adminApi';
import type { AdminEventFilter, AdminEventPage } from '../lib/adminApi';
import type { PublicSettings } from '../lib/api';
import { formatAt } from '../lib/calendar';
import type { AdminEvent, AdminEventSummary, EventStatus } from '../lib/events';
import { settingsStore } from '../lib/settings';
import { ADMIN_EVENTS } from '../lib/submissionApi';
import type { Translations } from '../translations';
import type { AdminTranslations } from './i18n';

const STATUSES: readonly EventStatus[] = ['pending', 'published', 'unpublished', 'rejected'];

/** An event's page or its form; `id` is null for a new event. */
type Open = { kind: 'event'; id: string } | { kind: 'form'; id: string | null };

export const useApp = () => useAdmin<AdminTranslations, Translations>();

/** The Events tab: every event, and the queue of those that wait for review. The Admin reads, writes and decides here. */
export function EventsPanel() {
  const { pt } = useApp();
  const [open, setOpen] = useState<Open | null>(null);
  const [filter, setFilter] = useState<AdminEventFilter>({ status: null, search: '' });
  /** What was open last: its button gets the focus back. */
  const [last, setLast] = useState<Open | null>(null);
  const notices = usePageNotices();
  const close = () => { setLast(open); setOpen(null); };

  if (open?.kind === 'form') {
    return (
      <EventForm id={open.id} onClose={() => (open.id ? setOpen({ kind: 'event', id: open.id }) : close())}
        onCreated={(id) => { setOpen({ kind: 'event', id }); notices.show('success', pt.eventCreated); }} />
    );
  }
  if (open) {
    return (
      <EventView id={open.id} onClose={close} onEdit={() => setOpen({ kind: 'form', id: open.id })}
        onDeleted={() => { setOpen(null); notices.show('success', pt.eventDeleted); }} />
    );
  }
  return <EventTable filter={filter} onFilter={setFilter} last={last} onOpen={setOpen} />;
}

/** Who submitted it. Nothing for an event of the Admin, or of a member who is gone. */
function useSubmitter() {
  const { t, pt } = useApp();
  return ({ submittedBy, agtUsername }: AdminEventSummary | AdminEvent): string | null => {
    if (submittedBy) return formatTranslation(pt.submittedByMember, { username: submittedBy });
    return agtUsername && formatTranslation(t.submittedByVisitor, { name: agtUsername });
  };
}

/** A time at the Admin's own UTC offset. */
function useTime() {
  const { locale, timeZone, timeZoneOffset } = useApp();
  return (value: string) => <time dateTime={value}>{formatAt(Date.parse(value), locale, timeZoneOffset, { dateStyle: 'medium', timeStyle: 'short' })} ({timeZone})</time>;
}

function EventTable({ filter, onFilter, last, onOpen }: {
  filter: AdminEventFilter;
  onFilter: (filter: AdminEventFilter) => void;
  last: Open | null;
  onOpen: (open: Open) => void;
}) {
  const admin = useApp();
  const { t, pt, locale } = admin;
  const [page, setPage] = useState<AdminEventPage | null>(null);
  const [search, setSearch] = useState(filter.search);
  const [loading, setLoading] = useState(false);
  const notices = usePageNotices();
  const submitterOf = useSubmitter();
  const time = useTime();
  const lastButton = useRef<HTMLButtonElement>(null);
  const shown = page !== null;
  useEffect(() => { if (shown) lastButton.current?.focus(); }, [shown]);

  useEffect(() => {
    const controller = new AbortController();
    // The counts stay in the filter meanwhile.
    listAdminEvents(filter, null, controller.signal).then(setPage)
      .catch((error: unknown) => { if (!controller.signal.aborted) notices.show('error', errorMessage(error, admin)); });
    return () => controller.abort();
  }, [filter]);

  async function loadMore(before: AdminEventPage) {
    setLoading(true);
    try {
      const next = await listAdminEvents(filter, before.nextCursor);
      setPage((now) => (now === before ? { ...next, items: [...before.items, ...next.items] } : now));
    } catch (error) {
      notices.show('error', errorMessage(error, admin));
    } finally {
      setLoading(false);
    }
  }

  const option = (label: string, count: number) => (page ? `${label} (${new Intl.NumberFormat(locale).format(count)})` : label);
  return (
    <section className="admin-panel" aria-labelledby="events-title">
      <h2 id="events-title">{t.tabEvents}</h2>
      <p>{t.eventsIntro}</p>
      <div className="form-actions">
        <button ref={last?.kind === 'form' ? lastButton : undefined} type="button" className="button button-primary" onClick={() => onOpen({ kind: 'form', id: null })}>{pt.newEvent}</button>
      </div>
      <form className="admin-toolbar" role="search" onSubmit={(event: FormEvent) => { event.preventDefault(); onFilter({ ...filter, search: search.trim() }); }}>
        <label className="field">
          <span>{t.status}</span>
          <select value={filter.status ?? ''} onChange={(event) => onFilter({ ...filter, status: (event.target.value || null) as EventStatus | null })}>
            <option value="">{option(t.anyStatus, page ? STATUSES.reduce((sum, status) => sum + page.counts[status], 0) : 0)}</option>
            {STATUSES.map((status) => <option key={status} value={status}>{option(pt[`status.${status}`], page?.counts[status] ?? 0)}</option>)}
          </select>
        </label>
        <label className="field">
          <span>{pt.searchEvents}</span>
          <input type="search" value={search} maxLength={200} onChange={(event) => setSearch(event.target.value)} />
        </label>
        <button type="submit" className="button button-secondary">{t.logSearch}</button>
      </form>
      {!page && <p className="loading-note" role="status">{t.loading}</p>}
      {page?.items.length === 0 && <p className="empty-note">{t.eventsEmpty}</p>}
      {page && page.items.length > 0 && (
        <ul className="member-list">
          {page.items.map((event) => (
            <li key={event.id} className="member-row">
              <div className="chips"><StatusChip t={pt} status={event.status} /><Chip>{event.type}</Chip></div>
              <div className="member-summary">
                <strong>{event.name}</strong>
                <span className="member-meta">{time(event.start)} · {event.galaxy} › {event.system}{submitterOf(event) && ` · ${submitterOf(event)}`}</span>
              </div>
              <div className="form-actions">
                <button ref={last?.id === event.id ? lastButton : undefined} type="button" className="button button-secondary" aria-label={`${t.view}: ${event.name}`}
                  onClick={() => onOpen({ kind: 'event', id: event.id })}>
                  {t.view}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {page?.nextCursor && (
        <div className="form-actions">
          <button type="button" className="button button-secondary" disabled={loading} onClick={() => void loadMore(page)}>{pt.loadMore}</button>
        </div>
      )}
    </section>
  );
}

/** One event as its page has it, with who submitted it and what the Admin can do with it. */
function EventView({ id, onClose, onEdit, onDeleted }: { id: string; onClose: () => void; onEdit: () => void; onDeleted: () => void }) {
  const admin = useApp();
  const { t, pt, locale } = admin;
  const [event, setEvent] = useState<AdminEvent | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const submitterOf = useSubmitter();
  const time = useTime();
  const heading = useRef<HTMLHeadingElement>(null);

  const load = useCallback(async () => {
    try {
      setEvent(await ADMIN_EVENTS.get(id));
      setFailure(null);
    } catch (error) {
      setFailure(error);
    }
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  const shown = event !== null;
  useEffect(() => { if (shown) heading.current?.focus(); }, [shown]);

  const { buttons, question } = useEventActions({
    t: pt, event, asAdmin: true, onEdit, onStale: () => void load(),
    onChanged: (after) => { if (after) setEvent(after as AdminEvent); else onDeleted(); },
  });

  const submitter = event && submitterOf(event);
  return (
    <section className="admin-panel" aria-labelledby={event ? 'event-title' : undefined}>
      <div className="form-actions">
        <button type="button" className="button button-secondary" onClick={onClose}>{t.backToEvents}</button>
      </div>
      {failure !== null && <p className="error-note" role="alert">{errorMessage(failure, admin)}</p>}
      {!event && failure === null && <p className="loading-note" role="status">{t.loading}</p>}
      {event && failure === null && (
        <>
          <h2 id="event-title" ref={heading} tabIndex={-1}>{event.name}</h2>
          <div className="chips"><StatusChip t={pt} status={event.status} /><Chip>{event.type}</Chip></div>
          <p>{pt.startLocal}: {time(event.start)}{event.end && <> · {pt.endLocal}: {time(event.end)}</>}{event.civilization && ` · ${pt.host}: ${event.civilization}`}</p>
          {submitter && <p>{submitter} · {pt.submittedAt} {time(event.submittedAt)}</p>}
          {event.legacyId && <p>{t.legacyId}: {event.legacyId}</p>}
          <ActionBar t={pt} label={pt.articleActions}>{buttons}</ActionBar>
          {event.coverUrl && (
            <figure className="event-cover">
              <SafeImage src={withAdminImages(event.coverUrl)} alt={formatTranslation(pt.coverArtworkFor, { name: event.name })} fallbackAlt="" />
            </figure>
          )}
          <EventDetails t={pt} locale={locale} event={event} glyphTool={null} />
          {event.description.trim() === '' ? <p>{pt.noDescription}</p> : <Markdown t={pt}>{withAdminImages(event.description)}</Markdown>}
          <EventLinks t={pt} links={event.links} headingLevel={3} />
          {question}
        </>
      )}
    </section>
  );
}

/** The form of the public pages, once the size limit of its cover is known. */
function EventForm({ id, onClose, onCreated }: { id: string | null; onClose: () => void; onCreated: (id: string) => void }) {
  const admin = useApp();
  const { t, pt, locale, timeZone, timeZoneOffset } = admin;
  const [maxImageBytes, setMaxImageBytes] = useState<number | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [pinned, setPinned] = useState(() => settingsStore.load().pinToolbar === true);
  useEffect(() => {
    const controller = new AbortController();
    apiRequest<PublicSettings>('/api/settings/public', { signal: controller.signal }).then(({ uploads }) => setMaxImageBytes(uploads.maxImageBytes))
      .catch((error: unknown) => { if (!controller.signal.aborted) setFailure(error); });
    return () => controller.abort();
  }, []);
  if (failure !== null) return <p className="error-note" role="alert">{errorMessage(failure, admin)}</p>;
  if (maxImageBytes === null) return <p className="loading-note" role="status">{t.loading}</p>;
  return (
    <SubmitPage t={pt} locale={locale} timeZone={{ label: timeZone, offsetMinutes: timeZoneOffset }} id={id} writer="admin" open maxImageBytes={maxImageBytes}
      pinned={pinned} onPin={setPinned} onSubmitted={(event) => onCreated(event!.id)} onClose={onClose} />
  );
}
