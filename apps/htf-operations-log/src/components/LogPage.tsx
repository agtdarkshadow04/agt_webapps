import { useEffect, useRef, useState } from 'react';
import { ApiError } from '@agt/core/lib/client';
import { errorText } from '@agt/core/lib/errors';
import { formatTranslation } from '@agt/core/lib/translations';
import { safeHttpUrl } from '@agt/core/lib/urls';
import { ExternalLinkIcon } from '@agt/core/ui/Icons';
import { SafeImage } from '@agt/core/ui/Markdown';
import { NavLink } from '@agt/core/ui/NavLink';
import { QuietLink } from '@agt/core/ui/QuietButton';
import { Reader } from '@agt/core/ui/Reader';
import { ShareLinks } from '@agt/core/ui/ShareLinks';
import { getLog } from '../lib/logApi';
import { agtStardate, portalCode } from '../lib/logFields';
import type { NamePage } from '../lib/logSearch';
import type { OperationsLog } from '../lib/logs';
import { logPlaces } from '../lib/logView';
import { logHref } from '../lib/pages';
import type { Translations } from '../translations';
import { LogChips } from './LogChips';
import { LogDates } from './LogDates';
import { NameLink, NameLinks } from './NameLinks';

interface LogPageProps {
  t: Translations;
  locale: string;
  id: string;
  historyAppUrl: string | null;
  publicUrl: string | null;
  pinned: boolean;
  onPin: (pinned: boolean) => void;
  onHome: () => void;
  onName: (page: NamePage) => void;
}

/** One published log, with everything it records. */
export function LogPage({ t, locale, id, historyAppUrl, publicUrl, pinned, onPin, onHome, onName }: LogPageProps) {
  const [log, setLog] = useState<OperationsLog | null>(null);
  const [failure, setFailure] = useState<unknown>(null);

  useEffect(() => {
    const controller = new AbortController();
    getLog(id, controller.signal).then(setLog)
      .catch((error: unknown) => { if (!controller.signal.aborted) setFailure(error); });
    return () => controller.abort();
  }, [id]);

  if (failure instanceof ApiError && failure.status === 404) return <MissingLog t={t} onHome={onHome} />;
  if (failure !== null) return <p className="error-note" role="alert">{errorText(failure, t)}</p>;
  if (!log) return <p className="loading-note" role="status">{t.loading}</p>;

  const dates = [log.startDate, log.endDate].filter(Boolean);
  return (
    <Reader t={t} id="log-title" title={log.title} text={log.body} plain pinned={pinned} onPin={onPin} chips={<LogChips t={t} log={log} />}
      facts={[
        { label: t.logDate, value: <LogDates dates={dates} locale={locale} /> },
        { label: t.stardateLabel, value: dates.map(agtStardate).join(' – ') },
        { label: t.reportedByLabel, value: <NameLink kind="traveller" name={log.reportingTraveller} onName={onName} /> },
      ]}
      actions={historyAppUrl && <QuietLink icon={<ExternalLinkIcon />} label={t.openInHistoryApp} href={historyAppUrl} />}>
      <LogImages t={t} images={log.images} />
      <LogDetails t={t} log={log} onName={onName} />
      <ShareLinks t={t} title={log.title} href={logHref(id)} isPublic publicUrl={publicUrl} />
    </Reader>
  );
}

function LogImages({ t, images }: { t: Translations; images: OperationsLog['images'] }) {
  if (images.length === 0) return null;
  return (
    <div className="log-images">
      {images.map((image, index) => (
        <figure key={index}>
          <SafeImage className="log-image" src={image.url} alt={image.caption} fallbackAlt={t.markdownImage} />
          {(image.caption || image.credit) && (
            <figcaption>
              {image.caption}
              {image.credit && <span className="log-credit">{formatTranslation(t.imageCredit, { credit: image.credit })}</span>}
            </figcaption>
          )}
        </figure>
      ))}
    </div>
  );
}

function LogDetails({ t, log, onName }: Pick<LogPageProps, 't' | 'onName'> & { log: OperationsLog }) {
  const portal = portalCode(log.coordinates, log.planetIndex);
  const links = log.links.map(safeHttpUrl).filter((link) => link !== null);
  return (
    <>
      <dl className="log-details">
        <div><dt>{t.location}</dt><dd>{logPlaces(log).join(' › ')}</dd></div>
        {log.coordinates && <div><dt>{t.galacticCoordinates}</dt><dd>{log.coordinates}</dd></div>}
        {portal && (
          <div>
            <dt>{t.portalAddress}</dt>
            <dd>
              {/* The glyphs for the eye; the code for screen readers, translation tools and copying. */}
              <span className="log-glyphs"><span className="portal-glyphs" aria-hidden="true" translate="no">{portal}</span></span>
              <span className="portal-code-value">{portal}</span>
              {log.planetIndex === null && <span className="log-note">{t.portalNoPlanet}</span>}
            </dd>
          </div>
        )}
        {log.mentionedTravellers.length > 0 && <div><dt>{t.mentionedTravellers}</dt><dd>{<NameLinks kind="traveller" names={log.mentionedTravellers} onName={onName} />}</dd></div>}
        {log.mentionedCivilizations.length > 0 && <div><dt>{t.mentionedCivilizations}</dt><dd>{<NameLinks kind="civilization" names={log.mentionedCivilizations} onName={onName} />}</dd></div>}
      </dl>
      {links.length > 0 && (
        <section className="log-links" aria-labelledby="log-links-heading">
          <h2 id="log-links-heading">{t.links}</h2>
          <ul>{links.map((link) => <li key={link}><a href={link} target="_blank" rel="noopener noreferrer">{link}</a></li>)}</ul>
        </section>
      )}
    </>
  );
}

/** In place of a log that does not exist or is not published: the page never says which. */
function MissingLog({ t, onHome }: { t: Translations; onHome: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <section className="state-panel" aria-labelledby="missing-log">
      <h1 id="missing-log" ref={heading} tabIndex={-1}>{t.logNotFoundHeading}</h1>
      <p role="alert">{t.logNotFound}</p>
      <p><NavLink className="back-link" href="/" onNavigate={onHome}>{t.backToLogs}</NavLink></p>
    </section>
  );
}
