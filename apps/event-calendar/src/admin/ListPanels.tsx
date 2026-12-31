import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { ApiError } from '@agt/core/lib/client';
import type { FieldError } from '@agt/core/lib/errors';
import { formatTranslation } from '@agt/core/lib/translations';
import { errorMessage, fieldMessage } from '@agt/core/ui/admin/context';
import { ConfirmDialog, Dialog } from '@agt/core/ui/Dialog';
import { FormField } from '@agt/core/ui/FormField';
import { TextField } from '@agt/core/ui/TextField';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { StatusChip } from '../components/EventReview';
import { CHANGES, HOLIDAYS } from '../lib/adminApi';
import { formatAt } from '../lib/calendar';
import { LIST_LIMITS, checkChange, checkHoliday, splitChanges } from '../lib/listInput';
import type { ChangeContent, HolidayContent } from '../lib/listInput';
import { useApp } from './EventsPanel';

interface ListField<Content> {
  name: keyof Content & string;
  label: string;
  type: 'text' | 'date' | 'lines';
  maxLength?: number;
  help?: string;
}

interface ListPanelProps<Item, Content> {
  title: string;
  intro: string;
  /** The button that adds one, and the title of its form. */
  addLabel: string;
  calls: {
    all: (signal?: AbortSignal) => Promise<Item[]>;
    create: (content: Content) => Promise<unknown>;
    replace: (item: Item, content: Content) => Promise<unknown>;
    remove: (item: Item) => Promise<unknown>;
  };
  empty: Content;
  contentOf: (item: Item) => Content;
  check: (content: Content) => { errors: FieldError[] };
  fields: ListField<Content>[];
  nameOf: (item: Item) => string;
  children: (item: Item) => ReactNode;
}

/** A short list that the Admin keeps. An entry that is not published is only here. */
function ListPanel<Item extends { id: string; version: number; published: boolean }, Content extends { published: boolean }>(
  { title, intro, addLabel, calls, empty, contentOf, check, fields, nameOf, children }: ListPanelProps<Item, Content>,
) {
  const admin = useApp();
  const { t, pt } = admin;
  const [items, setItems] = useState<Item[] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  /** The entry whose form is open; `item` is null for a new one. */
  const [editing, setEditing] = useState<{ item: Item | null } | null>(null);
  const [deleting, setDeleting] = useState<Item | null>(null);
  const [busy, setBusy] = useState(false);
  const notices = usePageNotices();

  const load = async (signal?: AbortSignal) => {
    try {
      setItems(await calls.all(signal));
      setFailure(null);
    } catch (error) {
      if (!signal?.aborted) setFailure(error);
    }
  };
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, []);

  async function change(run: () => Promise<unknown>, done: string) {
    if (busy) return;
    setBusy(true);
    notices.clear();
    try {
      await run();
      notices.show('success', done);
    } catch (error) {
      notices.show('error', errorMessage(error, admin));
    }
    // Also after a conflict, to show what someone else has changed.
    await load();
    setBusy(false);
  }

  return (
    <section className="admin-panel" aria-labelledby="list-title">
      <h2 id="list-title">{title}</h2>
      <p>{intro}</p>
      <div className="form-actions">
        <button type="button" className="button button-primary" onClick={() => setEditing({ item: null })}>{addLabel}</button>
      </div>
      {failure !== null && <p className="error-note" role="alert">{errorMessage(failure, admin)}</p>}
      {!items && failure === null && <p className="loading-note" role="status">{t.loading}</p>}
      {items?.length === 0 && <p className="empty-note">{t.nothingYet}</p>}
      {items && items.length > 0 && (
        <ul className="member-list">
          {items.map((item) => (
            <li key={item.id} className="member-row">
              <div className="chips"><StatusChip t={pt} status={item.published ? 'published' : 'unpublished'} /></div>
              <div className="member-summary">{children(item)}</div>
              <div className="form-actions">
                <button type="button" className="button button-secondary" aria-label={`${pt.edit}: ${nameOf(item)}`} onClick={() => setEditing({ item })}>{pt.edit}</button>
                <button type="button" className="button button-secondary" disabled={busy} aria-label={`${item.published ? pt.unpublish : pt.publish}: ${nameOf(item)}`}
                  onClick={() => void change(() => calls.replace(item, { ...contentOf(item), published: !item.published }), t.saved)}>
                  {item.published ? pt.unpublish : pt.publish}
                </button>
                <button type="button" className="button button-secondary" aria-label={`${pt.delete}: ${nameOf(item)}`} onClick={() => setDeleting(item)}>{pt.delete}</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <EntryDialog title={editing.item ? nameOf(editing.item) : addLabel} start={editing.item ? contentOf(editing.item) : empty} check={check} fields={fields}
          onSave={(content) => (editing.item ? calls.replace(editing.item, content) : calls.create(content))}
          onSaved={() => { setEditing(null); notices.show('success', t.saved); void load(); }} onClose={() => { setEditing(null); void load(); }} />
      )}
      {deleting && (
        <ConfirmDialog title={pt.delete} text={formatTranslation(t.confirmDeleteEntry, { name: nameOf(deleting) })} confirmLabel={pt.delete} cancelLabel={t.cancel}
          onCancel={() => setDeleting(null)} onConfirm={() => { setDeleting(null); void change(() => calls.remove(deleting), t.entryDeleted); }} />
      )}
    </section>
  );
}

interface EntryDialogProps<Content> extends Pick<ListPanelProps<never, Content>, 'check' | 'fields'> {
  title: string;
  start: Content;
  onSave: (content: Content) => Promise<unknown>;
  onSaved: () => void;
  onClose: () => void;
}

function EntryDialog<Content extends { published: boolean }>({ title, start, check, fields, onSave, onSaved, onClose }: EntryDialogProps<Content>) {
  const admin = useApp();
  const { t, pt } = admin;
  const [content, setContent] = useState(start);
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const first = useRef<HTMLInputElement>(null);

  async function save(event: FormEvent) {
    event.preventDefault();
    const found = check(content).errors;
    setErrors(found);
    setFailure('');
    if (found.length > 0) return;
    setBusy(true);
    try {
      await onSave(content);
      onSaved();
    } catch (error) {
      if (error instanceof ApiError && error.fields?.length) setErrors(error.fields);
      else setFailure(errorMessage(error, admin));
      setBusy(false);
    }
  }

  const change = (name: keyof Content, value: string | boolean) => setContent((now) => ({ ...now, [name]: value }));
  return (
    <Dialog t={pt} id="entry-dialog" title={title} size="medium" onClose={onClose} initialFocus={first} busy={busy}>
      <form className="form-stack" noValidate onSubmit={(event) => void save(event)}>
        {failure && <p className="error-note" role="alert">{failure}</p>}
        {fields.map(({ name, label, type, maxLength, help }, index) => {
          const wrong = errors.find(({ field }) => field === name);
          const error = wrong && fieldMessage(wrong, label, admin);
          const value = String(content[name]);
          if (type === 'lines') {
            return (
              <FormField key={name} label={label} help={help} error={error}>
                {(control) => <textarea {...control} rows={5} required maxLength={maxLength} value={value} onChange={(input) => change(name, input.target.value)} />}
              </FormField>
            );
          }
          return (
            <TextField key={name} ref={index === 0 ? first : undefined} label={label} help={help} error={error} type={type} required autoComplete="off" maxLength={maxLength} value={value}
              onChange={(input) => change(name, input.target.value)} />
          );
        })}
        <label className="check-field">
          <input type="checkbox" checked={content.published} onChange={(input) => change('published', input.target.checked)} />
          {pt['status.published']}
        </label>
        <div className="form-actions">
          <button type="button" className="button button-secondary" disabled={busy} onClick={onClose}>{t.cancel}</button>
          <button type="submit" className="button button-primary" disabled={busy}>{t.saveMember}</button>
        </div>
      </form>
    </Dialog>
  );
}

/** A day that is stored without a time (`YYYY-MM-DD`). */
const dayText = (date: string, locale: string) => formatAt(Date.parse(`${date}T00:00:00Z`), locale, 0, { dateStyle: 'long' });

export function HolidaysPanel() {
  const { t, pt, locale } = useApp();
  return (
    <ListPanel title={t.tabHolidays} intro={t.holidaysIntro} addLabel={t.newHoliday} calls={HOLIDAYS} check={checkHoliday}
      empty={{ name: '', civilization: '', date: '', type: '', published: true }}
      contentOf={({ name, civilization, date, type, published }): HolidayContent => ({ name, civilization, date, type, published })}
      nameOf={({ name }) => name}
      fields={[
        { name: 'name', label: t.name, type: 'text', maxLength: LIST_LIMITS.name },
        { name: 'civilization', label: pt.host, type: 'text', maxLength: LIST_LIMITS.civilization },
        { name: 'date', label: t.date, type: 'date', help: t.holidayDateHelp },
        { name: 'type', label: t.holidayType, type: 'text', maxLength: LIST_LIMITS.type },
      ]}>
      {(holiday) => (
        <>
          <strong>{holiday.name}</strong>
          <span className="member-meta"><time dateTime={holiday.date}>{dayText(holiday.date, locale)}</time>{` · ${holiday.civilization} · ${holiday.type}`}</span>
        </>
      )}
    </ListPanel>
  );
}

export function ChangeLogPanel() {
  const { t, locale } = useApp();
  return (
    <ListPanel title={t.tabChangeLog} intro={t.changeLogIntro} addLabel={t.newEntry} calls={CHANGES} check={checkChange}
      empty={{ date: new Date().toISOString().slice(0, 10), changes: '', published: true }}
      contentOf={({ date, changes, published }): ChangeContent => ({ date, changes, published })}
      nameOf={({ date }) => dayText(date, locale)}
      fields={[
        { name: 'date', label: t.date, type: 'date' },
        { name: 'changes', label: t.changes, type: 'lines', maxLength: LIST_LIMITS.changes, help: t.changesHelp },
      ]}>
      {(entry) => (
        <>
          <strong><time dateTime={entry.date}>{dayText(entry.date, locale)}</time></strong>
          <ul className="admin-list">{splitChanges(entry.changes).map((change, index) => <li key={index}>{change}</li>)}</ul>
        </>
      )}
    </ListPanel>
  );
}
