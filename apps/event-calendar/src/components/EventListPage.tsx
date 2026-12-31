import { useEffect, useState } from 'react';
import { errorText } from '@agt/core/lib/errors';
import { formatTranslation } from '@agt/core/lib/translations';
import { Card, CardList } from '@agt/core/ui/Cards';
import { Chip } from '@agt/core/ui/Chip';
import { TitleBar } from '@agt/core/ui/TitleBar';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { formatAt } from '../lib/calendar';
import type { ManagedEventSummary } from '../lib/events';
import { eventHref } from '../lib/pages';
import { listManagedEvents } from '../lib/submissionApi';
import type { EventListKind } from '../lib/submissionApi';
import type { Translations } from '../translations';
import { StatusChip } from './EventReview';

interface EventListPageProps {
  t: Translations;
  locale: string;
  timeZone: { label: string; offsetMinutes: number };
  kind: EventListKind;
  onOpen: (id: string) => void;
}

/** The member's own events, or those that wait for the Moderators: the newest first. An event's page has what can be done with it. */
export function EventListPage({ t, locale, timeZone, kind, onOpen }: EventListPageProps) {
  const [items, setItems] = useState<ManagedEventSummary[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);
  const notices = usePageNotices();

  useEffect(() => {
    const controller = new AbortController();
    listManagedEvents(kind, null, controller.signal).then((page) => { setItems(page.items); setNext(page.nextCursor); })
      .catch((error: unknown) => { if (!controller.signal.aborted) setFailure(error); });
    return () => controller.abort();
  }, [kind]);

  async function loadMore(shown: ManagedEventSummary[]) {
    setLoading(true);
    notices.clear();
    try {
      const page = await listManagedEvents(kind, next);
      setItems([...shown, ...page.items]);
      setNext(page.nextCursor);
    } catch (error) {
      notices.show('error', errorText(error, t));
    } finally {
      setLoading(false);
    }
  }

  const time = (value: string) => <time dateTime={value}>{formatAt(Date.parse(value), locale, timeZone.offsetMinutes, { dateStyle: 'medium', timeStyle: 'short' })}</time>;
  return (
    <section aria-labelledby="events-title">
      <TitleBar id="events-title" title={kind === 'moderation' ? t.moderation : t.mySubmissions} />
      {failure !== null && <p className="error-note" role="alert">{errorText(failure, t)}</p>}
      {!items && failure === null && <p className="loading-note" role="status">{t.loading}</p>}
      {items?.length === 0 && <p>{kind === 'moderation' ? t.moderationEmpty : t.noSubmissions}</p>}
      {items && items.length > 0 && (
        <CardList>
          {items.map((event) => (
            <Card key={event.id} title={event.name} href={eventHref(event.id)} onOpen={() => onOpen(event.id)} image={event.coverUrl}
              chips={<><StatusChip t={t} status={event.status} /><Chip>{event.type}</Chip></>}
              facts={(
                <>
                  {t.submittedAt} {time(event.submittedAt)}
                  {kind === 'moderation' && <> · {event.submittedBy ? formatTranslation(t.submittedByMember, { username: event.submittedBy }) : t.submittedAnonymously}</>}
                </>
              )}>
              <p>{time(event.start)} ({timeZone.label})<br />{event.galaxy} › {event.region} › {event.system}</p>
            </Card>
          ))}
        </CardList>
      )}
      {items && next && <button type="button" className="button button-secondary" disabled={loading} onClick={() => void loadMore(items)}>{t.loadMore}</button>}
    </section>
  );
}
