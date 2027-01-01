/** The form of the write page: what it starts from, and what in it differs from the log. Pure, no DOM. */
import { changedLogFields, emptyLog, tidyLog } from './logInput';
import type { LogContent, ManagedLogDetails } from './logs';

/** What the writer began with: the log's version, and for a proposal that of the open one, 0 for none. Others may have changed either since. */
export interface LogBase { version: number; proposalVersion: number }

/** What a private draft holds: the form, and the proposed change that it began with. The core keeps the log's version. */
export type LogDraft = { [Field in keyof LogContent]: LogContent[Field] } & { proposalVersion: number };

/** A published log that the member may not change in place: what they write is a proposal. */
export const isProposing = ({ actions }: ManagedLogDetails): boolean => !actions.includes('edit') && actions.includes('revise');
export const isEditable = (log: ManagedLogDetails | null): boolean => log === null || log.actions.includes('edit') || isProposing(log);

/** Whether nobody else has the log: a new one, or one that is still a draft. It may be incomplete, and saves itself. */
export const isOwnDraft = (log: ManagedLogDetails | null): boolean => log === null || log.status === 'draft';

export const baseOf = (log: ManagedLogDetails): LogBase => ({
  version: log.version, proposalVersion: isProposing(log) && log.proposal ? log.proposal.version : 0,
});
export const isSameBase = (one: LogBase, other: LogBase): boolean => one.version === other.version && one.proposalVersion === other.proposalVersion;

const contentOf = (log: LogContent): LogContent =>
  Object.fromEntries(Object.keys(emptyLog('')).map((key) => [key, log[key as keyof LogContent]])) as unknown as LogContent;

/** The form as the log has it. An open proposal is what goes on being written. */
export const formOf = (log: ManagedLogDetails): LogContent => contentOf(isProposing(log) && log.proposal ? log.proposal.content : log);

/** A private draft in the form of the log as it is now. Only a reviewer chooses the reporting traveller. */
export function withDraft(log: ManagedLogDetails, draft: LogDraft, reviewer: boolean): LogContent {
  const form = contentOf(draft);
  return reviewer ? form : { ...form, reportingTraveller: formOf(log).reportingTraveller };
}

/** The fields in which the form differs from the log. What the server would drop, such as an empty link, counts for nothing. */
export const changedFormFields = (log: ManagedLogDetails, form: LogContent): (keyof LogContent)[] =>
  changedLogFields(tidyLog(formOf(log)), tidyLog(form));
