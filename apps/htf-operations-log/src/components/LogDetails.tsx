import { safeHttpUrl } from '@agt/core/lib/urls';
import { PortalAddress } from '@agt/core/ui/PortalAddress';
import { portalCode } from '../lib/logFields';
import type { NamePage } from '../lib/logSearch';
import type { OperationsLog } from '../lib/logs';
import { logPlaces } from '../lib/logView';
import type { Translations } from '../translations';
import { NameLinks } from './NameLinks';

interface LogDetailsProps {
  t: Translations;
  log: OperationsLog;
  /** Opens the page of a name. Without it, the names are text. */
  onName?: (page: NamePage) => void;
  /** Of the heading above the links. */
  headingLevel?: 2 | 3;
}

/** What a log records besides its text and images: where it happened, who it names, and its links. */
export function LogDetails({ t, log, onName, headingLevel = 2 }: LogDetailsProps) {
  const portal = portalCode(log.coordinates, log.planetIndex);
  const links = log.links.map(safeHttpUrl).filter((link) => link !== null);
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  const names = (kind: NamePage['kind'], all: string[]) => (onName ? <NameLinks kind={kind} names={all} onName={onName} /> : all.join(', '));
  return (
    <>
      <dl className="log-details">
        <div><dt>{t.location}</dt><dd>{logPlaces(log).join(' › ')}</dd></div>
        {log.coordinates && <div><dt>{t.galacticCoordinates}</dt><dd>{log.coordinates}</dd></div>}
        {portal && (
          <div>
            <dt>{t.portalAddress}</dt>
            <dd>
              <PortalAddress code={portal} />
              {log.planetIndex === null && <span className="log-note">{t.portalNoPlanet}</span>}
            </dd>
          </div>
        )}
        {log.mentionedTravellers.length > 0 && <div><dt>{t.mentionedTravellers}</dt><dd>{names('traveller', log.mentionedTravellers)}</dd></div>}
        {log.mentionedCivilizations.length > 0 && <div><dt>{t.mentionedCivilizations}</dt><dd>{names('civilization', log.mentionedCivilizations)}</dd></div>}
      </dl>
      {links.length > 0 && (
        <section className="log-links" aria-labelledby="log-links-heading">
          <Heading id="log-links-heading">{t.links}</Heading>
          <ul>{links.map((link) => <li key={link}><a href={link} target="_blank" rel="noopener noreferrer">{link}</a></li>)}</ul>
        </section>
      )}
    </>
  );
}
