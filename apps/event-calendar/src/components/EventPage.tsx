import { useEffect, useRef, useState } from 'react';
import { ApiError } from '@agt/core/lib/client';
import { errorText } from '@agt/core/lib/errors';
import { portalAddressOf } from '@agt/core/lib/portal';
import { formatTranslation } from '@agt/core/lib/translations';
import { safeHttpUrl } from '@agt/core/lib/urls';
import { Chip } from '@agt/core/ui/Chip';
import { BookmarkIcon, CalendarIcon } from '@agt/core/ui/Icons';
import { SafeImage } from '@agt/core/ui/Markdown';
import { NavLink } from '@agt/core/ui/NavLink';
import { PortalAddress } from '@agt/core/ui/PortalAddress';
import { QuietButton, QuietLink } from '@agt/core/ui/QuietButton';
import { Reader } from '@agt/core/ui/Reader';
import { ShareLinks } from '@agt/core/ui/ShareLinks';
import { dayOf, formatAt, monthOf } from '../lib/calendar';
import { getEvent, glyphToolUrl } from '../lib/eventApi';
import { EVERY_EVENT } from '../lib/eventSearch';
import type { CalendarEvent } from '../lib/events';
import { eventHref, viewHref } from '../lib/pages';
import type { Translations } from '../translations';

interface EventPageProps {
  t: Translations;
  locale: string;
  timeZone: { label: string; offsetMinutes: number };
  /** Its ID, or the one that links from before version 1 have. */
  id: string;
  /** The event is there, under this ID. */
  onFound: (id: string) => void;
  onHome: () => void;
  onMonth: (month: string) => void;
  isBookmarked: (id: string) => boolean;
  onBookmark: (id: string) => void;
  glyphTool: string | null;
  publicUrl: string | null;
  pinned: boolean;
  onPin: (pinned: boolean) => void;
}

/** One event: when and where it is, who hosts it, and what they say about it. */
export function EventPage({ t, locale, timeZone, id, onFound, onHome, onMonth, isBookmarked, onBookmark, glyphTool, publicUrl, pinned, onPin }: EventPageProps) {
  const [event, setEvent] = useState<CalendarEvent | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const { offsetMinutes } = timeZone;

  useEffect(() => {
    // An old link has just got the event's own address.
    if (event?.id === id) return undefined;
    const controller = new AbortController();
    getEvent(id, controller.signal).then((found) => { setEvent(found); onFound(found.id); })
      .catch((error: unknown) => { if (!controller.signal.aborted) setFailure(error); });
    return () => controller.abort();
  }, [id]);

  if (failure instanceof ApiError && failure.status === 404) return <MissingEvent t={t} onHome={onHome} />;
  if (failure !== null) return <p className="error-note" role="alert">{errorText(failure, t)}</p>;
  if (!event) return <p className="loading-note" role="status">{t.loading}</p>;

  const local = (time: string) => <time dateTime={time}>{formatAt(Date.parse(time), locale, offsetMinutes, { dateStyle: 'full', timeStyle: 'short' })} ({timeZone.label})</time>;
  const month = monthOf(dayOf(Date.parse(event.start), offsetMinutes));
  return (
    <Reader t={t} id="event-title" title={event.name} text={event.description} pinned={pinned} onPin={onPin}
      chips={<Chip>{event.type}</Chip>}
      facts={[
        { label: t.startLocal, value: local(event.start) },
        ...(event.end ? [{ label: t.endLocal, value: local(event.end) }] : []),
        ...(event.civilization ? [{ label: t.host, value: event.civilization }] : []),
      ]}
      actions={(
        <>
          <QuietButton icon={<BookmarkIcon />} label={t.bookmark} aria-pressed={isBookmarked(event.id)} onClick={() => onBookmark(event.id)} />
          <QuietLink icon={<CalendarIcon />} label={t.showInCalendar} href={viewHref({ kind: 'home', month, filters: EVERY_EVENT })} onNavigate={() => onMonth(month)} />
        </>
      )}
      cover={(
        <>
          {event.coverUrl && (
            <figure className="event-cover">
              <SafeImage src={event.coverUrl} alt={formatTranslation(t.coverArtworkFor, { name: event.name })} fallbackAlt="" />
            </figure>
          )}
          <EventDetails t={t} locale={locale} event={event} glyphTool={glyphTool} />
        </>
      )}>
      {event.description.trim() === '' && <p>{t.noDescription}</p>}
      <EventLinks t={t} links={event.links} />
      <ShareLinks t={t} title={event.name} href={eventHref(event.id)} isPublic publicUrl={publicUrl} />
    </Reader>
  );
}

/** Where an event is, and its time for everyone. */
function EventDetails({ t, locale, event, glyphTool }: Pick<EventPageProps, 't' | 'locale' | 'glyphTool'> & { event: CalendarEvent }) {
  const utc = (time: string) => <time dateTime={time}>{formatAt(Date.parse(time), locale, 0, { dateStyle: 'medium', timeStyle: 'short' })}</time>;
  return (
    <section aria-label={t.eventInformation}>
      <dl className="event-details">
        <div><dt>{t.startUtc}</dt><dd>{utc(event.start)}</dd></div>
        {event.end && <div><dt>{t.endUtc}</dt><dd>{utc(event.end)}</dd></div>}
        <div><dt>{t.galaxy}</dt><dd>{event.galaxy}</dd></div>
        <div><dt>{t.region}</dt><dd>{event.region}</dd></div>
        <div><dt>{t.system}</dt><dd>{event.system}</dd></div>
        {event.planet && <div><dt>{t.planet}</dt><dd>{event.planet}</dd></div>}
        <div className="event-portal">
          <dt>{t.portalCode}</dt>
          <dd>
            <PortalAddress code={event.portalCode} />
            {glyphTool && portalAddressOf(event.portalCode) && (
              <a className="event-glyph-tool" href={glyphToolUrl(glyphTool, event)} target="_blank" rel="noopener noreferrer">
                {t.openGlyphTool}<span className="sr-only">{` (${t.opensInNewTab})`}</span>
              </a>
            )}
          </dd>
        </div>
        <div><dt>{t.eventId}</dt><dd>{event.id}</dd></div>
      </dl>
    </section>
  );
}

function EventLinks({ t, links }: { t: Translations; links: string[] }) {
  const safe = links.map(safeHttpUrl).filter((link) => link !== null);
  if (safe.length === 0) return null;
  return (
    <section className="event-links" aria-labelledby="event-links-heading">
      <h2 id="event-links-heading">{t.relatedLinks}</h2>
      <ul>{safe.map((link) => <li key={link}><a href={link} target="_blank" rel="noopener noreferrer">{link}</a></li>)}</ul>
    </section>
  );
}

/** In place of an event that does not exist or is not published: the page never says which. */
function MissingEvent({ t, onHome }: { t: Translations; onHome: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <section className="state-panel" aria-labelledby="missing-event">
      <h1 id="missing-event" ref={heading} tabIndex={-1}>{t.eventNotFound}</h1>
      <p role="alert">{t.eventNotFoundText}</p>
      <p><NavLink className="back-link" href="/" onNavigate={onHome}>{t.backToCalendar}</NavLink></p>
    </section>
  );
}
