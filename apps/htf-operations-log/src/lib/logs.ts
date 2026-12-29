/** A published log, as the API and the pages have it. */

export interface LogImage {
  /** An absolute address, or the path of an uploaded image. */
  url: string;
  caption: string;
  credit: string;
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
