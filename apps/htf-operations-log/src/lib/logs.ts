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
