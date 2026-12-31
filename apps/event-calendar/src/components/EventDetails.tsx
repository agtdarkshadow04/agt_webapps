import { portalAddressOf } from '@agt/core/lib/portal';
import { safeHttpUrl } from '@agt/core/lib/urls';
import { PortalAddress } from '@agt/core/ui/PortalAddress';
import { formatAt } from '../lib/calendar';
import { glyphToolUrl } from '../lib/eventApi';
import type { CalendarEvent } from '../lib/events';
import type { Translations } from '../translations';

/** Where an event is, and its time for everyone. */
export function EventDetails({ t, locale, event, glyphTool }: {
  t: Translations;
  locale: string;
  event: CalendarEvent;
  /** The tool that opens its portal address, if the calendar has one. */
  glyphTool: string | null;
}) {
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

export function EventLinks({ t, links, headingLevel = 2 }: { t: Translations; links: string[]; headingLevel?: 2 | 3 }) {
  const Heading = `h${headingLevel}` as const;
  const safe = links.map(safeHttpUrl).filter((link) => link !== null);
  if (safe.length === 0) return null;
  return (
    <section className="event-links" aria-labelledby="event-links-heading">
      <Heading id="event-links-heading">{t.relatedLinks}</Heading>
      <ul>{safe.map((link) => <li key={link}><a href={link} target="_blank" rel="noopener noreferrer">{link}</a></li>)}</ul>
    </section>
  );
}
