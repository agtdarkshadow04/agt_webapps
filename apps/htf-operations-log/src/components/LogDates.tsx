import { Fragment } from 'react';
import { formatLogDate } from '../lib/logView';

/** A date, or the first and the last one. */
export function LogDates({ dates, locale }: { dates: string[]; locale: string }) {
  return dates.map((date, index) => <Fragment key={index}>{index > 0 && ' – '}<time dateTime={date}>{formatLogDate(date, locale)}</time></Fragment>);
}
