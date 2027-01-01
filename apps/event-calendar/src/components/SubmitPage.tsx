import { useEffect, useRef, useState } from 'react';
import type { InputHTMLAttributes } from 'react';
import { ApiError } from '@agt/core/lib/client';
import { localInputToUtcIso } from '@agt/core/lib/datetime';
import { coreFieldError, errorText } from '@agt/core/lib/errors';
import type { FieldError } from '@agt/core/lib/errors';
import { withAdminImages } from '@agt/core/lib/imageApi';
import { formatTranslation } from '@agt/core/lib/translations';
import type { Locale } from '@agt/core/lib/translations';
import { UPLOAD_ACCEPT, formatBytes, imageFileProblem } from '@agt/core/lib/uploads';
import { Chip } from '@agt/core/ui/Chip';
import { DetailsDialog } from '@agt/core/ui/DetailsDialog';
import { FormField } from '@agt/core/ui/FormField';
import { SaveIcon, SendIcon, SlidersIcon } from '@agt/core/ui/Icons';
import { SafeImage } from '@agt/core/ui/Markdown';
import { TextField } from '@agt/core/ui/TextField';
import { TitleBar } from '@agt/core/ui/TitleBar';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { useUnsavedWork } from '@agt/core/ui/useUnsavedWork';
import { MarkdownEditor } from '@agt/markdown-editor/ui/MarkdownEditor';
import { formatAt } from '../lib/calendar';
import { EMPTY_FORM, contentOf, formOf, moveForm } from '../lib/eventForm';
import type { EventForm } from '../lib/eventForm';
import { EVENT_LIMITS, checkEvent } from '../lib/eventInput';
import { eventErrorText, eventLabel } from '../lib/eventTexts';
import type { ManagedEvent } from '../lib/events';
import { ADMIN_EVENTS, MEMBER_EVENTS, submitAsVisitor } from '../lib/submissionApi';
import type { Translations } from '../translations';
import { StatusChip } from './EventReview';
import { VisitorDialog } from './VisitorDialog';

interface SubmitPageProps {
  t: Translations;
  locale: Locale;
  timeZone: { label: string; offsetMinutes: number };
  /** The event to edit, or null for a new one. */
  id: string | null;
  /**
   * A visitor's event needs an AGT username and a captcha. Only members put images in the text. The Admin's form is in the
   * dashboard, and the event is not published until they do so.
   */
  writer: 'visitor' | 'member' | 'admin';
  /** Whether new events are taken at the moment. */
  open: boolean;
  maxImageBytes: number;
  pinned: boolean;
  onPin: (pinned: boolean) => void;
  /** A new event is stored; a visitor does not get it back. */
  onSubmitted: (event: ManagedEvent | null) => void;
  /** Back to the event, or to the calendar if it is new. */
  onClose: () => void;
}

/** The event's cover: as it is stored, as a file that goes out with the event, or none. */
type Cover = { id: string; url: string } | { file: File } | null;

/** What the page itself shows. The other fields are in Details, which opens when only they need attention. */
const onPage = ({ field }: FieldError) => field === 'name' || field === 'type' || field === 'description';

/**
 * The form of an event. Its name, type and description are on the page; the rest is in **Details**. A new event goes to the
 * Moderators with **Submit for review**; one that still waits for them is changed with Save. The Admin has the same form.
 */
export function SubmitPage({ t, locale, timeZone, id, writer, open, maxImageBytes, pinned, onPin, onSubmitted, onClose }: SubmitPageProps) {
  const { offsetMinutes } = timeZone;
  const isAdmin = writer === 'admin';
  const calls = isAdmin ? ADMIN_EVENTS : MEMBER_EVENTS;
  const [event, setEvent] = useState<ManagedEvent | null>(null);
  const [form, setForm] = useState<EventForm>(EMPTY_FORM);
  const [cover, setCover] = useState<Cover>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<'details' | 'visitor' | null>(null);
  const [visitorError, setVisitorError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const notices = usePageNotices();
  const unsaved = useUnsavedWork({ t, dirty });

  /** The UTC offset that the times of the form are at. */
  const formOffset = useRef(offsetMinutes);
  useEffect(() => {
    const from = formOffset.current;
    formOffset.current = offsetMinutes;
    if (from !== offsetMinutes) setForm((now) => moveForm(now, from, offsetMinutes));
  }, [offsetMinutes]);

  const show = (loaded: ManagedEvent) => {
    setEvent(loaded);
    setForm(formOf(loaded, formOffset.current));
    setCover(loaded.coverImageId && loaded.coverUrl ? { id: loaded.coverImageId, url: loaded.coverUrl } : null);
    setDirty(false);
  };
  useEffect(() => {
    if (!id) return undefined;
    const controller = new AbortController();
    calls.get(id, controller.signal).then(show).catch((error: unknown) => { if (!controller.signal.aborted) setFailure(error); });
    return () => controller.abort();
  }, [id]);

  if (!id && !open) {
    return (
      <section className="state-panel" aria-labelledby="submit-title">
        <h1 id="submit-title">{t.addEvent}</h1>
        <p>{t['error.submissions_closed']}</p>
      </section>
    );
  }
  if (failure !== null) return <p className="error-note" role="alert">{errorText(failure, t)}</p>;
  if (id && !event) return <p className="loading-note" role="status">{t.loading}</p>;

  const editable = !event || event.actions.includes('edit');
  const locked = busy || !editable;
  const change = (next: Partial<EventForm>) => { setForm((now) => ({ ...now, ...next })); setDirty(true); };
  const changeCover = (next: Cover) => { setCover(next); setDirty(true); };

  const showErrors = (found: FieldError[]) => {
    setErrors(found);
    if (found.length === 0) return;
    // What is wrong may be out of sight, behind the text.
    notices.show('error', t.checkHighlightedFields);
    if (!found.some(onPage)) setDialog('details');
  };
  const fail = (error: unknown) => {
    if (error instanceof ApiError && error.fields?.length) showErrors(error.fields);
    else notices.show('error', errorText(error, t));
  };
  const content = (coverImageId: string | null) => contentOf(form, coverImageId, offsetMinutes);
  /** The server's rules before sending; the server decides. */
  const isComplete = () => {
    const problem = cover && 'file' in cover ? imageFileProblem(cover.file, maxImageBytes) : null;
    const found = [
      ...checkEvent(content(null)).errors,
      ...(problem ? [coreFieldError('coverImageId', problem === 'size' ? 'too_long' : 'invalid_format', '')] : []),
    ];
    showErrors(found);
    return found.length === 0;
  };
  const coverProblem = cover && 'file' in cover && imageFileProblem(cover.file, maxImageBytes);

  /** The ID of the member's cover, once it is uploaded. A second try finds it there. */
  async function storeCover(): Promise<string | null> {
    if (!cover || 'id' in cover) return cover && cover.id;
    const { id: stored, url } = await calls.upload(cover.file);
    setCover({ id: stored, url });
    return stored;
  }

  async function send(run: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await run();
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  }

  const save = () => {
    notices.clear();
    if (!event || locked || !isComplete()) return;
    void send(async () => {
      show(await calls.replace(event, content(await storeCover())));
      notices.show('success', t.changesSaved);
    });
  };
  const submit = () => {
    notices.clear();
    if (locked || !isComplete()) return;
    if (writer !== 'visitor') {
      void send(async () => {
        const created = await calls.create(content(await storeCover()));
        unsaved.finish(() => onSubmitted(created));
      });
    } else {
      setVisitorError(null);
      setDialog('visitor');
    }
  };
  const submitVisitor = (visitor: { agtUsername: string; captcha: string }) => {
    setVisitorError(null);
    void send(async () => {
      try {
        await submitAsVisitor(content(null), { ...visitor, cover: cover && 'file' in cover ? cover.file : null });
        unsaved.finish(() => onSubmitted(null));
      } catch (error) {
        setAttempt((count) => count + 1);
        const inForm = error instanceof ApiError && error.fields?.some(({ field }) => field !== 'agtUsername');
        if (inForm) {
          setDialog(null);
          throw error;
        }
        setVisitorError(errorText(error, t));
      }
    });
  };

  const errorOf = (field: string) => {
    const error = errors.find((found) => found.field.split('.')[0] === field);
    return error && eventErrorText(t, error);
  };
  const field = (name: keyof EventForm, more: InputHTMLAttributes<HTMLInputElement> & { help?: string } = {}) => (
    <TextField label={eventLabel(t, name)} autoComplete="off" disabled={locked} error={errorOf(name)} value={form[name]}
      onChange={(input) => change({ [name]: input.target.value })} {...more} />
  );
  const time = (name: 'start' | 'end', required: boolean) => {
    const utc = localInputToUtcIso(form[name], offsetMinutes);
    return field(name, {
      type: 'datetime-local', required, help: utc ? formatTranslation(t.utcPreview, { value: formatAt(Date.parse(utc), locale, 0, { dateStyle: 'medium', timeStyle: 'short' }) }) : undefined,
    });
  };
  const start = localInputToUtcIso(form.start, offsetMinutes);
  const facts = [
    ...(start ? [{ label: t.startLocal, value: `${formatAt(Date.parse(start), locale, offsetMinutes, { dateStyle: 'medium', timeStyle: 'short' })} (${timeZone.label})` }] : []),
    ...(form.system.trim() ? [{ label: t.system, value: `${form.galaxy.trim()} › ${form.system.trim()}` }] : []),
  ];
  const coverError = coverProblem
    ? coverProblem === 'size' ? formatTranslation(t.imageTooLarge, { max: formatBytes(maxImageBytes, locale) }) : t.imageTypeProblem
    : errorOf('coverImageId');

  return (
    <section className="write-page" aria-labelledby="submit-title">
      <TitleBar id="submit-title" title={event ? t.editEvent : t.addEvent} level={isAdmin ? 2 : 1} onSubmit={() => { if (event) save(); }}
        fields={(
          <>
            {field('name', { maxLength: EVENT_LIMITS.name, required: true })}
            {field('type', { maxLength: EVENT_LIMITS.type, required: true })}
            <button type="button" className="button button-secondary" aria-haspopup="dialog" onClick={() => setDialog('details')}>
              <SlidersIcon />{errors.some((error) => !onPage(error)) ? formatTranslation(t.editorNeedsAttention, { name: t.detailsButton }) : t.detailsButton}
            </button>
            {!event && <button type="button" className="button button-primary" disabled={busy} onClick={submit}>{isAdmin ? <><SaveIcon />{t.createEvent}</> : <><SendIcon />{t.submitForReview}</>}</button>}
          </>
        )}
        chips={event ? <StatusChip t={t} status={event.status} /> : <Chip>{t.newEvent}</Chip>} facts={facts} />
      {!event && <p>{isAdmin ? t.createEventIntro : t.submissionIntro}</p>}
      {!editable && <p className="admin-notice">{t.readOnlyEvent}</p>}
      <MarkdownEditor t={t} locale={locale} text={form.description} onChange={(description) => change({ description })} onSave={event ? save : undefined} onClose={onClose}
        readOnly={locked} error={errorOf('description')} maxLength={EVENT_LIMITS.description} maxImageBytes={writer === 'member' ? maxImageBytes : null}
        pinned={pinned} onPin={onPin} previewText={isAdmin ? withAdminImages : undefined} />

      {dialog === 'details' && (
        <DetailsDialog t={t} title={t.eventDetails} disabled={locked} onClose={() => setDialog(null)}>
          <p>{formatTranslation(t.dateTimeZoneHelp, { timeZone: timeZone.label })}</p>
          <div className="write-row">{time('start', true)}{time('end', false)}</div>
          <div className="write-row">
            {field('civilization', { maxLength: EVENT_LIMITS.civilization })}
            {field('galaxy', { maxLength: EVENT_LIMITS.galaxy, required: true })}
          </div>
          <div className="write-row">
            {field('region', { maxLength: EVENT_LIMITS.region, required: true })}
            {field('system', { maxLength: EVENT_LIMITS.system, required: true })}
          </div>
          <div className="write-row">
            {field('planet', { maxLength: EVENT_LIMITS.planet })}
            {field('portalCode', { maxLength: 12, required: true, spellCheck: false, help: t.portalCodeHelp })}
          </div>
          <FormField label={t.relatedLinks} help={t.relatedLinksHelp} error={errorOf('links')}>
            {(control) => <textarea {...control} rows={3} value={form.links} onChange={(input) => change({ links: input.target.value })} />}
          </FormField>
          <FormField label={t.coverImage} help={formatTranslation(t.imageFileHelp, { max: formatBytes(maxImageBytes, locale) })} error={coverError}>
            {(control) => (
              <input {...control} type="file" accept={UPLOAD_ACCEPT} onChange={(input) => {
                const file = input.target.files?.[0];
                if (file) changeCover({ file });
                // The name is below, also once Details is opened again; and the same file can be chosen again after Remove.
                input.target.value = '';
              }} />
            )}
          </FormField>
          {cover && (
            <div className="cover-choice">
              {'file' in cover ? <span>{cover.file.name}</span> : <SafeImage src={isAdmin ? withAdminImages(cover.url) : cover.url} alt={t.coverImage} fallbackAlt={t.coverImage} />}
              <button type="button" className="button button-secondary" onClick={() => changeCover(null)}>{t.removeCover}</button>
            </div>
          )}
        </DetailsDialog>
      )}
      {dialog === 'visitor' && (
        <VisitorDialog t={t} locale={locale} error={visitorError} busy={busy} attempt={attempt} onSend={submitVisitor} onClose={() => setDialog(null)} />
      )}
      {unsaved.dialog}
    </section>
  );
}
