/** Logs as the API and the pages have them. */
import type { LogActionName, LogStatus } from './logRules';

export interface LogImage {
  /** An absolute address, or the path of an uploaded image. */
  url: string;
  caption: string;
  credit: string;
}

/** What a log says, exactly as the published CSV needs it: empty text for what is not given, never null. */
export interface LogContent {
  title: string;
  body: string;
  startDate: string;
  endDate: string;
  significance: string;
  eventType: string;
  galaxy: string;
  region: string;
  system: string;
  planet: string;
  coordinates: string;
  planetIndex: number | null;
  reportingTraveller: string;
  /** Separated by commas. */
  mentionedTravellers: string;
  mentionedCivilizations: string;
  /** Up to five and up to three, by position: a log from the sheet can have an empty first one. */
  links: string[];
  images: LogImage[];
}

/** What everyone may read of a published log: no status, order, author or review. */
export interface OperationsLog {
  id: string;
  title: string;
  /** Plain text: the published CSV carries it too. */
  body: string;
  /** `YYYY-MM-DD`. */
  startDate: string;
  /** `YYYY-MM-DD`, or empty. */
  endDate: string;
  significance: string;
  eventType: string;
  galaxy: string;
  region: string;
  system: string;
  planet: string;
  /** `XXXX:XXXX:XXXX:XXXX`, or empty. */
  coordinates: string;
  /** The planet's index in its system (0–15), the portal code's first digit; null when not given. */
  planetIndex: number | null;
  reportingTraveller: string;
  mentionedTravellers: string[];
  mentionedCivilizations: string[];
  links: string[];
  images: LogImage[];
  publishedAt: string;
}

export interface LogPage {
  items: OperationsLog[];
  nextCursor: string | null;
  /** How many there are on all pages. */
  total: number;
}

/** What the published logs say about a traveller or a civilization. */
export interface NameRecord {
  /** As the logs spell it. */
  name: string;
  /** How many logs have the name: reported by them, mentioning them, or both. */
  logs: number;
  /** Always 0 for a civilization. */
  reported: number;
  mentioned: number;
  /** The first and the last start date. */
  firstDate: string;
  lastDate: string;
}

/** The names in the published logs, each once, for the suggestions of the Filters dialog. */
export interface LogNames { regions: string[]; systems: string[]; travellers: string[]; civilizations: string[] }

export type TimelineEntry = Pick<OperationsLog, 'id' | 'title' | 'startDate' | 'endDate' | 'significance' | 'eventType'>;
export interface TimelineYear { year: number; stardateYear: number; logs: TimelineEntry[] }

export interface Count { key: string; count: number }
/** The most frequent values, and how many different ones there are. */
export interface TopCounts { rows: Count[]; distinct: number }
export interface LogStats { total: number; years: Count[]; significances: Count[]; eventTypes: Count[]; regions: TopCounts; travellers: TopCounts }

/** A step in a log's history. */
export interface LogEvent { id: string; actorName: string; action: LogAction; note: string; createdAt: string }
export const LOG_EVENTS = [
  'imported', 'created', 'submitted', 'resubmitted', 'withdrawn', 'changes_requested', 'rejected', 'published', 'unpublished', 'edited',
  'revision_submitted', 'revision_changes_requested', 'revision_accepted', 'revision_rejected', 'revision_withdrawn',
] as const;
export type LogAction = (typeof LOG_EVENTS)[number];

/** A log as its author and the reviewers have it. */
export interface ManagedLog extends LogContent {
  id: string;
  status: LogStatus;
  /** Goes up with each change. A change names the version it is based on. */
  version: number;
  authorId: string | null;
  /** Null for an imported log, and once the member is deleted. */
  authorName: string | null;
  submittedAt: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Whether a change of the published log waits for review, or for its author. */
  proposalStatus: ProposalStatus | null;
}

export type ProposalStatus = 'submitted' | 'changes_requested';

/** The open change of a published log. Everyone else still reads the log as it was. */
export interface Proposal { status: ProposalStatus; version: number; authorName: string; content: LogContent; submittedAt: string }

/** One log with everything about it. */
export interface ManagedLogDetails extends ManagedLog {
  /** The oldest first. */
  events: LogEvent[];
  proposal: Proposal | null;
  /** What the reader may do now. */
  actions: LogActionName[];
  /** Publishing it now can announce it on Discord. */
  canAnnounce: boolean;
}

export interface ManagedLogPage { items: ManagedLog[]; nextCursor: string | null; total: number }
/** How many logs each status has, and all of them but the drafts. */
export type LogStatusCounts = Record<LogStatus | 'any', number>;
export interface AdminLogPage extends ManagedLogPage { counts: LogStatusCounts }

/** What waits for the member: logs and changes sent back to them, and, for reviewers, those to review. */
export interface LogCounts { changesRequested: number; review: number | null }
