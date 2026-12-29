/**
 * Writing and review: who may do what with a log is in `src/lib/logRules.ts`, and here is what each step does. Every
 * change names the version it is based on, and every step is in the log's history.
 */
import { coreFieldError } from '@agt/core/lib/errors';
import type { FieldError } from '@agt/core/lib/errors';
import { parseUploadUrl } from '@agt/core/lib/uploads';
import { errorsOf, isUuidV4, lengthOf } from '@agt/core/lib/validation';
import { HttpError } from '@agt/core/server/http';
import { getUpload } from '@agt/core/server/repository/uploads';
import { changedLogFields, checkLog, logFieldError, titleNotice } from '../src/lib/logInput';
import { MAX_NOTE_LENGTH, allowedLogActions, canSeeLog, canSetReportingTraveller, isManager } from '../src/lib/logRules';
import type { LogActionName, LogStatus, LogViewer, RevisionStatus } from '../src/lib/logRules';
import type { LogAction, LogContent, ManagedLog, ManagedLogDetails } from '../src/lib/logs';
import type { AppContext } from './context';
import { canAnnounce, queueAnnouncement } from './discord';
import { insertLog } from './repository';
import * as repo from './repository/writing';

/** Who does it. The name goes into the history. */
export interface LogActor { viewer: LogViewer; name: string }

const eventActor = ({ viewer, name }: LogActor): repo.EventActor =>
  ({ actorType: viewer.kind, actorId: viewer.kind === 'member' ? viewer.id : null, actorName: name });

const notFound = () => new HttpError(404, 'not_found', 'Log not found.');
const conflict = () => new HttpError(409, 'conflict', 'The log was changed meanwhile. Load it again and try once more.');

function refuse(errors: FieldError[]): void {
  if (errors.length > 0) throw new HttpError(400, 'validation_failed', errors[0].message, errors);
}

type NoteRule = 'none' | 'optional' | 'required';

function checkNote(note: string, rule: NoteRule): string {
  const text = note.trim();
  if (rule === 'required' && !text) refuse([coreFieldError('note', 'required', 'The note')]);
  if (lengthOf(text) > MAX_NOTE_LENGTH) refuse([coreFieldError('note', 'too_long', 'The note', { max: MAX_NOTE_LENGTH })]);
  return rule === 'none' ? '' : text;
}

interface Step<Status> { action: LogActionName; status: Status; event: LogAction; note: NoteRule }

/** The steps that put a log in another status. Submitting it again has an event of its own. */
export const LOG_STEPS = {
  submit: { action: 'submit', status: 'submitted', event: 'submitted', note: 'none' },
  withdraw: { action: 'withdraw', status: 'draft', event: 'withdrawn', note: 'none' },
  publish: { action: 'publish', status: 'published', event: 'published', note: 'none' },
  'request-changes': { action: 'requestChanges', status: 'changes_requested', event: 'changes_requested', note: 'required' },
  reject: { action: 'reject', status: 'rejected', event: 'rejected', note: 'optional' },
  unpublish: { action: 'unpublish', status: 'unpublished', event: 'unpublished', note: 'optional' },
} as const satisfies Record<string, Step<LogStatus>>;
export type LogStep = keyof typeof LOG_STEPS;

/** The decisions on a proposed change. */
export const PROPOSAL_STEPS = {
  accept: { action: 'acceptRevision', status: 'accepted', event: 'revision_accepted', note: 'none' },
  'request-changes': { action: 'requestRevisionChanges', status: 'changes_requested', event: 'revision_changes_requested', note: 'required' },
  reject: { action: 'rejectRevision', status: 'rejected', event: 'revision_rejected', note: 'optional' },
  /** By its author: the change is gone. */
  withdraw: { action: 'withdrawRevision', status: null, event: 'revision_withdrawn', note: 'none' },
} as const satisfies Record<string, Step<RevisionStatus | null>>;
export type ProposalStep = keyof typeof PROPOSAL_STEPS;

export interface Saved { log: ManagedLogDetails; notices: FieldError[]; changed: string[] }

/** What a route does with the logs for one actor. Everything that writes runs inside the route's data write. */
export function logWorkflow(context: AppContext, actor: LogActor) {
  const { db } = context;
  const { viewer } = actor;

  /** What the actor may not see does not exist for them. */
  function load(id: string): { log: ManagedLog; open: repo.OpenRevision | null } {
    const log = isUuidV4(id) ? repo.getManagedLog(db, id.toLowerCase()) : null;
    if (!log || !canSeeLog(viewer, log)) throw notFound();
    return { log, open: log.status === 'published' ? repo.getOpenRevision(db, log.id) : null };
  }

  function allow(action: LogActionName, { log, open }: ReturnType<typeof load>): void {
    if (!allowedLogActions(viewer, log, open).includes(action)) throw new HttpError(403, 'forbidden', 'You may not do this with this log.');
  }

  function get(id: string): ManagedLogDetails {
    const { log, open } = load(id);
    const actions = allowedLogActions(viewer, log, open);
    return {
      ...log, events: repo.listLogEvents(db, log.id), actions, canAnnounce: actions.includes('publish') && canAnnounce(context, log.id),
      proposal: open && { status: open.status, version: open.version, authorName: open.authorName, content: open.content, submittedAt: open.submittedAt },
    };
  }

  /** The actor's own uploads, and the images that are there already, whoever uploaded them. */
  function imageErrors(images: LogContent['images'], present: LogContent['images']): FieldError[] {
    return images.flatMap(({ url }, index) => {
      const named = parseUploadUrl(url);
      if (!named || present.some((image) => image.url === url)) return [];
      const upload = getUpload(db, named.id);
      if (upload && upload.extension === named.extension && viewer.kind === 'member' && upload.uploadedBy === viewer.id) return [];
      return [coreFieldError(`images.${index}.url`, 'not_allowed', 'The image')];
    });
  }

  /** What is stored of a request, and the notices about it. */
  function checked(raw: LogContent, { draft, current }: { draft: boolean; current?: ReturnType<typeof load> }): { log: LogContent; notices: FieldError[] } {
    // A Traveller's logs have their own name, or the one that a reviewer has given the log.
    const reportingTraveller = canSetReportingTraveller(viewer) ? raw.reportingTraveller : current?.log.reportingTraveller || actor.name;
    const { log, errors } = checkLog({ ...raw, reportingTraveller }, { draft });
    refuse([...errors, ...imageErrors(log.images, [...current?.log.images ?? [], ...current?.open?.content.images ?? []])]);
    const similar = repo.similarLogs(db, { id: current?.log.id ?? null, title: log.title, startDate: log.startDate, system: log.system }, viewer);
    return {
      log,
      notices: errorsOf(
        titleNotice(log.title),
        similar.title === undefined ? null : logFieldError('title', 'duplicate_title', { title: similar.title }),
        similar.dateAndSystem === undefined ? null : logFieldError('startDate', 'duplicate_date_system', { title: similar.dateAndSystem }),
      ),
    };
  }

  const record = (id: string, event: LogAction, note = '') => repo.insertLogEvent(db, id, eventActor(actor), event, note);

  return {
    viewer,
    get,

    create(raw: LogContent): Saved {
      const { log, notices } = checked(raw, { draft: true });
      const id = db.transaction(() => {
        const created = insertLog(db, {
          ...log, status: 'draft', sortKey: null, submittedAt: null, publishedAt: null, authorId: viewer.kind === 'member' ? viewer.id : null,
        });
        record(created, 'created');
        return created;
      })();
      return { log: get(id), notices, changed: [] };
    },

    /** Changes a log in place. The history names whoever changes another's log, or a published one. */
    update(id: string, version: number, raw: LogContent): Saved {
      const current = load(id);
      if (current.log.version !== version) throw conflict();
      if (current.open && isManager(viewer)) throw new HttpError(409, 'revision_open', 'Decide on the proposed change before you edit the log.');
      allow('edit', current);
      const { log, notices } = checked(raw, { draft: current.log.status === 'draft', current });
      const changed = changedLogFields(current.log, log);
      db.transaction(() => {
        if (!repo.updateLogContent(db, current.log.id, version, log)) throw conflict();
        const byAuthor = viewer.kind === 'member' && viewer.id === current.log.authorId;
        if (changed.length > 0 && (!byAuthor || current.log.status === 'published')) record(current.log.id, 'edited');
      })();
      return { log: get(current.log.id), notices, changed };
    },

    /** With `notify`, the first publication of a log is announced on Discord, if that is on. */
    take(step: LogStep, id: string, version: number, { note = '', notify = false } = {}): { log: ManagedLogDetails; announced: boolean } {
      const { action, status, event, note: rule } = LOG_STEPS[step];
      const current = load(id);
      const { log, open } = current;
      if (log.version !== version) throw conflict();
      allow(action, current);
      const text = checkNote(note, rule);
      if (step === 'submit' || step === 'publish') refuse(checkLog(log).errors);
      const announced = db.transaction(() => {
        const announce = step === 'publish' && notify && canAnnounce(context, log.id);
        if (!repo.updateLogStatus(db, log.id, version, status)) throw conflict();
        record(log.id, step === 'submit' && log.submittedAt !== null ? 'resubmitted' : event, text);
        // Only a published log has proposed changes: the text of this one is edited in place from now on.
        if (step === 'unpublish' && open) {
          repo.updateRevisionStatus(db, open.id, open.version, 'rejected');
          record(log.id, 'revision_rejected');
        }
        return announce && queueAnnouncement(context, log.id);
      })();
      return { log: get(log.id), announced };
    },

    remove(id: string, version: number): ManagedLog {
      const current = load(id);
      if (current.log.version !== version) throw conflict();
      allow('delete', current);
      if (!repo.deleteLog(db, current.log.id, version)) throw conflict();
      return current.log;
    },

    /** Proposes a change of a published log, or replaces the open one, which needs its version. */
    propose(id: string, version: number, proposalVersion: number | null, raw: LogContent): Saved {
      const current = load(id);
      const { open } = current;
      if (current.log.version !== version || (open?.version ?? null) !== proposalVersion) throw conflict();
      allow('revise', current);
      const { log, notices } = checked(raw, { draft: false, current });
      const changed = changedLogFields(current.log, log);
      if (changed.length === 0) refuse([logFieldError('proposal', 'unchanged')]);
      db.transaction(() => {
        if (!open) repo.insertRevision(db, current.log, eventActor(actor), log);
        else if (!repo.updateRevision(db, open.id, open.version, version, log)) throw conflict();
        if (open?.status !== 'submitted') record(current.log.id, 'revision_submitted');
      })();
      return { log: get(current.log.id), notices, changed };
    },

    decide(step: ProposalStep, id: string, proposalVersion: number, note = ''): ManagedLogDetails {
      const { action, status, event, note: rule } = PROPOSAL_STEPS[step];
      const current = load(id);
      const { log, open } = current;
      if (!open) throw notFound();
      if (open.version !== proposalVersion) throw conflict();
      allow(action, current);
      const text = checkNote(note, rule);
      db.transaction(() => {
        if (step === 'accept' && !repo.updateLogContent(db, log.id, log.version, open.content)) throw conflict();
        const decided = status === null ? repo.deleteRevision(db, open.id, open.version) : repo.updateRevisionStatus(db, open.id, open.version, status);
        if (!decided) throw conflict();
        record(log.id, event, text);
      })();
      return get(log.id);
    },
  };
}
