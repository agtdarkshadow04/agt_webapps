import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@agt/core/lib/client';
import { errorText } from '@agt/core/lib/errors';
import type { MemberSession } from '@agt/core/lib/members';
import { safeHttpUrl } from '@agt/core/lib/urls';
import { ExternalLinkIcon } from '@agt/core/ui/Icons';
import { NavLink } from '@agt/core/ui/NavLink';
import { QuietLink } from '@agt/core/ui/QuietButton';
import { Reader } from '@agt/core/ui/Reader';
import { History } from '@agt/core/ui/Review';
import { ShareLinks } from '@agt/core/ui/ShareLinks';
import { getLog } from '../lib/logApi';
import { agtStardate, portalCode } from '../lib/logFields';
import type { NamePage } from '../lib/logSearch';
import type { ManagedLogDetails, OperationsLog } from '../lib/logs';
import { logPlaces, readableLog } from '../lib/logView';
import { logHref } from '../lib/pages';
import { getManagedLog } from '../lib/writingApi';
import type { Translations } from '../translations';
import { LogChips, StatusChips } from './LogChips';
import { LogDates } from './LogDates';
import { LogImages } from './LogImages';
import { LatestNote, LogProposal, useLogActions } from './LogReview';
import { NameLink, NameLinks } from './NameLinks';
import { PortalAddress } from './PortalAddress';

interface LogPageProps {
  t: Translations;
  locale: string;
  offsetMinutes: number;
  id: string;
  /** Undefined until the server has said who is signed in. */
  member: MemberSession | null | undefined;
  historyAppUrl: string | null;
  publicUrl: string | null;
  pinned: boolean;
  onPin: (pinned: boolean) => void;
  onHome: () => void;
  onName: (page: NamePage) => void;
  onEdit: () => void;
  /** Something changed that the header counts. */
  onChanged: () => void;
  onDeleted: () => void;
}

/** The log as the member may work on it, or null: everyone else reads it once it is published. */
async function findManaged(id: string, signal?: AbortSignal): Promise<ManagedLogDetails | null> {
  try {
    return await getManagedLog(id, signal);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

/** One log, with everything it records. Its author and the reviewers also see where it stands, and take it further. */
export function LogPage(props: LogPageProps) {
  const { t, locale, offsetMinutes, id, member, historyAppUrl, publicUrl, pinned, onPin, onHome, onName, onEdit, onChanged, onDeleted } = props;
  const [log, setLog] = useState<OperationsLog | null>(null);
  const [managed, setManaged] = useState<ManagedLogDetails | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const viewer = member === undefined ? undefined : member?.id ?? null;

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const found = viewer ? await findManaged(id, signal) : null;
      setLog(found ? readableLog(found) : await getLog(id, signal));
      setManaged(found);
      setFailure(null);
    } catch (error) {
      if (!signal?.aborted) setFailure(error);
    }
  }, [id, viewer]);

  useEffect(() => {
    if (viewer === undefined) return undefined;
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load, viewer]);

  const show = (after: ManagedLogDetails | null) => {
    onChanged();
    if (!after) {
      onDeleted();
      return;
    }
    setLog(readableLog(after));
    setManaged(after);
  };

  const actions = useLogActions({ t, log: managed, onEdit, onChanged: show, onStale: load });

  if (failure instanceof ApiError && failure.status === 404) return <MissingLog t={t} onHome={onHome} />;
  if (failure !== null) return <p className="error-note" role="alert">{errorText(failure, t)}</p>;
  if (!log) return <p className="loading-note" role="status">{t.loading}</p>;

  const isPublished = !managed || managed.status === 'published';
  const dates = [log.startDate, log.endDate].filter(Boolean);
  return (
    <>
      <Reader t={t} id="log-title" title={log.title || t.untitled} text={log.body} plain pinned={pinned} onPin={onPin}
        chips={<>{managed && <StatusChips t={t} log={managed} />}<LogChips t={t} log={log} /></>}
        facts={[
          { label: t.logDate, value: <LogDates dates={dates} locale={locale} /> },
          { label: t.stardateLabel, value: dates.map(agtStardate).join(' – ') },
          ...(log.reportingTraveller ? [{ label: t.reportedByLabel, value: <NameLink kind="traveller" name={log.reportingTraveller} onName={onName} /> }] : []),
        ]}
        actions={(
          <>
            {actions.buttons}
            {historyAppUrl && isPublished && <QuietLink icon={<ExternalLinkIcon />} label={t.openInHistoryApp} href={historyAppUrl} />}
          </>
        )}
        cover={managed && <><LatestNote t={t} log={managed} /><LogProposal t={t} log={managed} locale={locale} offsetMinutes={offsetMinutes} /></>}>
        <LogImages t={t} images={log.images} />
        <LogDetails t={t} log={log} onName={onName} />
        {isPublished && <ShareLinks t={t} title={log.title} href={logHref(id)} isPublic publicUrl={publicUrl} />}
        {managed && (
          <History t={t} locale={locale} offsetMinutes={offsetMinutes}
            steps={managed.events.map(({ action, ...step }) => ({ ...step, label: t[`event.${action}`] }))} />
        )}
      </Reader>
      {actions.question}
    </>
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
              <PortalAddress code={portal} />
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
