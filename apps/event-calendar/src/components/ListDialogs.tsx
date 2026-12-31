import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { errorText } from '@agt/core/lib/errors';
import { Dialog } from '@agt/core/ui/Dialog';
import { CakeIcon, HistoryIcon } from '@agt/core/ui/Icons';
import { formatAt } from '../lib/calendar';
import { listChanges, listHolidays } from '../lib/eventApi';
import type { Translations } from '../translations';

interface ListDialogProps {
  t: Translations;
  locale: string;
  onClose: () => void;
}

/** A day that is stored without a time (`YYYY-MM-DD`). */
const Day = ({ date, locale }: { date: string; locale: string }) =>
  <time dateTime={date}>{formatAt(Date.parse(`${date}T00:00:00Z`), locale, 0, { dateStyle: 'long' })}</time>;

/** The national holidays of the AGT's civilizations, through the year. */
export function HolidaysDialog({ t, locale, onClose }: ListDialogProps) {
  return (
    <Dialog t={t} id="holidays-dialog" title={t.nationalHolidays} icon={<CakeIcon />} onClose={onClose}>
      <Loaded t={t} load={listHolidays} empty={t.noNationalHolidays}>
        {(holiday) => (
          <>
            <h3>{holiday.name}</h3>
            <p><Day date={holiday.date} locale={locale} />{` · ${holiday.civilization} · ${holiday.type}`}</p>
          </>
        )}
      </Loaded>
    </Dialog>
  );
}

/** What changed in the calendar, the newest first. */
export function ChangeLogDialog({ t, locale, onClose }: ListDialogProps) {
  return (
    <Dialog t={t} id="change-log-dialog" title={t.changeLog} icon={<HistoryIcon />} onClose={onClose}>
      <Loaded t={t} load={listChanges} empty={t.noChangeLogEntries}>
        {({ date, changes }) => (
          <>
            <h3><Day date={date} locale={locale} /></h3>
            <ul>{changes.map((change, index) => <li key={index}>{change}</li>)}</ul>
          </>
        )}
      </Loaded>
    </Dialog>
  );
}

interface LoadedProps<Item> {
  t: Translations;
  /** Always the same function. */
  load: (signal: AbortSignal) => Promise<Item[]>;
  empty: string;
  children: (item: Item) => ReactNode;
}

function Loaded<Item extends { id: string }>({ t, load, empty, children }: LoadedProps<Item>) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(setItems).catch((error: unknown) => { if (!controller.signal.aborted) setFailure(error); });
    return () => controller.abort();
  }, [load]);
  if (failure !== null) return <p className="error-note" role="alert">{errorText(failure, t)}</p>;
  if (!items) return <p className="loading-note" role="status">{t.loading}</p>;
  if (items.length === 0) return <p className="empty-note">{empty}</p>;
  return <ul className="dialog-list">{items.map((item) => <li key={item.id}>{children(item)}</li>)}</ul>;
}
