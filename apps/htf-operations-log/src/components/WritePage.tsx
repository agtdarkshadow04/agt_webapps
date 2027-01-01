import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@agt/core/lib/client';
import { errorText } from '@agt/core/lib/errors';
import type { FieldError } from '@agt/core/lib/errors';
import { leavePage } from '@agt/core/lib/leaving';
import type { MemberSession } from '@agt/core/lib/members';
import { formatTranslation } from '@agt/core/lib/translations';
import { parseUploadUrl } from '@agt/core/lib/uploads';
import { ActionBar, ActionBarSpace } from '@agt/core/ui/ActionBar';
import { Chip } from '@agt/core/ui/Chip';
import { DetailsDialog } from '@agt/core/ui/DetailsDialog';
import { FormField } from '@agt/core/ui/FormField';
import { ImagePlusIcon, LinkIcon, SaveIcon, SendIcon, SlidersIcon, XIcon } from '@agt/core/ui/Icons';
import { ImageDialog } from '@agt/core/ui/ImageDialog';
import { SafeImage } from '@agt/core/ui/Markdown';
import { PortalAddress } from '@agt/core/ui/PortalAddress';
import { QuietButton } from '@agt/core/ui/QuietButton';
import { TextField } from '@agt/core/ui/TextField';
import { TitleBar } from '@agt/core/ui/TitleBar';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { useUnsavedWork } from '@agt/core/ui/useUnsavedWork';
import { EVENT_TYPES, GALAXIES, MAX_PLANET_INDEX, SIGNIFICANCES, agtStardate, portalCode } from '../lib/logFields';
import { LOG_LIMITS, checkLog, emptyLog } from '../lib/logInput';
import { logErrorText, logLabel } from '../lib/logTexts';
import type { LogContent, LogImage, ManagedLogDetails } from '../lib/logs';
import { formatLogDate } from '../lib/logView';
import { canReview } from '../lib/pages';
import { createLog, getManagedLog, proposeChange, replaceLog, takeStep } from '../lib/writingApi';
import type { Translations } from '../translations';
import { StatusChips } from './LogChips';
import { LatestNote } from './LogReview';

interface WritePageProps {
  t: Translations;
  locale: string;
  /** The log to change, or null for a new one. */
  id: string | null;
  member: MemberSession;
  maxImageBytes: number;
  pinned: boolean;
  onPin: (pinned: boolean) => void;
  /** The new log's ID after its first save, for the address. */
  onCreated: (id: string) => void;
  /** Something changed that the header counts. */
  onChanged: () => void;
  /** Back to the log, or to the archive if there is none; with a message once it was sent for review. */
  onLeave: (id: string | null, message?: string) => void;
}

const AUTOSAVE_MS = 2500;
const today = () => new Date().toISOString().slice(0, 10);
/** What the page itself shows of a log, or says about all of it. The other fields are in Details, which opens when only they need attention. */
const onPage = (field: string) => ['title', 'body', 'images', 'proposal'].includes(field.split('.')[0]);
/** A published log that the member may not change in place: what they write is a proposal. */
const isProposing = (log: ManagedLogDetails | null) => log !== null && !log.actions.includes('edit') && log.actions.includes('revise');
const isDraft = (log: ManagedLogDetails | null) => log === null || log.status === 'draft';

const contentOf = (log: LogContent): LogContent =>
  Object.fromEntries(Object.keys(emptyLog('')).map((key) => [key, log[key as keyof LogContent]])) as unknown as LogContent;

/**
 * The form of a log. The title, the text and the images are on the page; the rest is in **Details**. A draft saves itself
 * as its author types, and goes to the Archivists with **Submit for review**. A published log changes at once for a
 * Manager; for everyone else, what they write is a proposed change that waits for an Archivist.
 */
export function WritePage({ t, locale, id, member, maxImageBytes, pinned, onPin, onCreated, onChanged, onLeave }: WritePageProps) {
  const [log, setLog] = useState<ManagedLogDetails | null>(null);
  const [form, setForm] = useState<LogContent>(() => ({ ...emptyLog(today()), reportingTraveller: member.displayName }));
  const [loading, setLoading] = useState(id !== null);
  const [failure, setFailure] = useState<unknown>(null);
  const [errors, setErrors] = useState<FieldError[]>([]);
  /** What the server finds unusual about the log as saved. It stops nothing. */
  const [remarks, setRemarks] = useState<FieldError[]>([]);
  const [dirty, setDirty] = useState(false);
  const [autosaved, setAutosaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<'details' | 'upload' | null>(null);
  const notices = usePageNotices();
  const reviewer = canReview(member);

  // Saves run one after another, each with the form as it is when it starts, so nothing typed meanwhile is lost:
  // `changes` counts the edits, and the form stays dirty until a save has sent them all.
  const formRef = useRef(form);
  const logRef = useRef<ManagedLogDetails | null>(null);
  const changes = useRef(0);
  const savedChanges = useRef(0);
  const saves = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    if (!id) return undefined;
    const controller = new AbortController();
    getManagedLog(id, controller.signal).then((loaded) => {
      logRef.current = loaded;
      // An open proposal is what goes on being written.
      formRef.current = contentOf(isProposing(loaded) && loaded.proposal ? loaded.proposal.content : loaded);
      setLog(loaded);
      setForm(formRef.current);
      setLoading(false);
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      setFailure(error);
      setLoading(false);
    });
    return () => controller.abort();
    // Only once: a new log keeps its form when its first save gives it an ID.
  }, []);

  /** After the member's own Save or Submit, Details opens if nothing else on the page needs attention. */
  const showErrors = (found: FieldError[], reveal: boolean) => {
    setErrors(found);
    if (reveal && found.length > 0 && !found.some(({ field }) => onPage(field))) setDialog('details');
  };
  const fail = (error: unknown, reveal: boolean) => {
    if (error instanceof ApiError && error.fields?.length) {
      showErrors(error.fields, reveal);
      const proposal = error.fields.find(({ field }) => field === 'proposal');
      if (proposal) notices.show('error', logErrorText(t, proposal));
    } else notices.show('error', errorText(error, t));
  };

  const latest = useRef({ fail, onCreated, t });
  latest.current = { fail, onCreated, t };
  /** Saves the form, after a save that is still running. Null after a failure, which it shows. */
  const save = useCallback((quiet: boolean): Promise<ManagedLogDetails | null> => {
    const run = async () => {
      const { fail, onCreated, t } = latest.current;
      const current = logRef.current;
      const count = changes.current;
      notices.clear();
      try {
        const saved = current ? await replaceLog(current, formRef.current) : await createLog(formRef.current);
        logRef.current = saved.log;
        savedChanges.current = count;
        setLog(saved.log);
        setDirty(changes.current !== count);
        setErrors([]);
        setRemarks(saved.notices);
        if (!current) onCreated(saved.log.id);
        if (!quiet) notices.show('success', isDraft(current) ? t.draftSaved : t.changesSaved);
        return saved.log;
      } catch (error) {
        fail(error, !quiet);
        return null;
      }
    };
    const next = saves.current.then(run);
    saves.current = next;
    return next;
  }, [notices]);

  const proposing = isProposing(log);
  const draft = isDraft(log);
  const editable = log === null || proposing || log.actions.includes('edit');
  const locked = busy || !editable;
  const canSubmit = log === null || proposing || log.actions.includes('submit');

  useEffect(() => {
    if (!dirty || !draft || locked) return undefined;
    const timer = setTimeout(() => void save(true).then((saved) => { if (saved) setAutosaved(true); }), AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [dirty, form, draft, locked, save]);

  /** The log with every change so far: waits for a save in flight, then saves what is left. */
  const saveAll = async (): Promise<ManagedLogDetails | null> => {
    await saves.current;
    const current = logRef.current;
    return current && changes.current === savedChanges.current ? current : save(true);
  };
  // A draft is saved on the way out; for anything else, leaving asks first.
  const unsaved = useUnsavedWork({
    t, dirty, save: draft && editable && !busy ? async () => (await saveAll()) !== null && changes.current === savedChanges.current : null,
  });

  const change = (next: Partial<LogContent>) => {
    formRef.current = { ...formRef.current, ...next };
    changes.current += 1;
    setForm(formRef.current);
    setDirty(true);
    setAutosaved(false);
  };

  /** The server's rules before sending; the server decides. */
  const complete = (): boolean => {
    const found = checkLog(formRef.current).errors;
    showErrors(found, true);
    return found.length === 0;
  };
  const canSave = !locked && !proposing;
  const saveNow = () => { if (canSave && (draft || complete())) void save(false); };

  async function submit() {
    notices.clear();
    if (locked || !complete()) return;
    setBusy(true);
    try {
      await saves.current;
      const current = logRef.current;
      if (current && proposing) {
        await proposeChange(current, formRef.current);
        onChanged();
        unsaved.finish(() => onLeave(current.id, t.revisionSubmitted));
        return;
      }
      const saved = await saveAll();
      if (!saved) return;
      await takeStep(saved, 'submit');
      onChanged();
      unsaved.finish(() => onLeave(saved.id, t.logSubmitted));
    } catch (error) {
      fail(error, true);
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <p className="loading-note" role="status">{t.loading}</p>;
  if (failure !== null) return <p className="error-note" role="alert">{errorText(failure, t)}</p>;

  const errorOf = (field: string) => {
    const error = errors.find((found) => found.field === field);
    return error && logErrorText(t, error);
  };
  const close = () => onLeave(logRef.current?.id ?? null);
  const text = (field: 'startDate' | 'endDate' | 'region' | 'system' | 'planet' | 'coordinates' | 'reportingTraveller' | 'mentionedTravellers' | 'mentionedCivilizations',
    more: { type?: 'date'; max?: number; help?: string; required?: boolean; readOnly?: boolean } = {}) => (
    <TextField label={logLabel(t, field)} type={more.type} maxLength={more.max} help={more.help} required={more.required} readOnly={more.readOnly}
      autoComplete="off" error={errorOf(field)} value={form[field]} onChange={(event) => change({ [field]: event.target.value })} />
  );
  const choice = (field: 'significance' | 'eventType' | 'galaxy', values: readonly string[]) => (
    <FormField label={logLabel(t, field)} error={errorOf(field)}>
      {(control) => (
        <select {...control} required value={form[field]} onChange={(event) => change({ [field]: event.target.value })}>
          {field !== 'galaxy' && <option value="">{t.chooseOption}</option>}
          {values.map((value) => <option key={value} value={value}>{field === 'galaxy' ? value : t[`${field}.${value}` as keyof Translations]}</option>)}
        </select>
      )}
    </FormField>
  );
  const linkError = errors.find(({ field }) => field.split('.')[0] === 'links');
  const portal = portalCode(form.coordinates, form.planetIndex);
  const detailsWrong = errors.some(({ field }) => !onPage(field));
  const imagesFull = form.images.length >= LOG_LIMITS.images;
  const submitLabel = proposing ? (log?.proposal ? t.updateRevision : t.submitRevision) : draft ? t.submitForReview : t.resubmit;

  return (
    <section className="write-page" aria-labelledby="write-title">
      <TitleBar id="write-title" title={proposing ? t.proposeChange : log ? t.editHeading : t.newLog} onSubmit={saveNow}
        fields={(
          <>
            <TextField label={t.fieldTitle} disabled={locked} value={form.title} maxLength={LOG_LIMITS.title} required error={errorOf('title')}
              onChange={(event) => change({ title: event.target.value })} />
            <button type="button" className="button button-secondary" aria-haspopup="dialog" onClick={() => setDialog('details')}>
              <SlidersIcon />{detailsWrong ? formatTranslation(t.editorNeedsAttention, { name: t.detailsButton }) : t.detailsButton}
            </button>
            {canSubmit && editable && (
              <button type="button" className="button button-primary" disabled={busy} onClick={() => void submit()}><SendIcon />{submitLabel}</button>
            )}
          </>
        )}
        chips={(
          <>
            {log ? <StatusChips t={t} log={log} /> : <Chip>{t.statusNew}</Chip>}
            <span className="write-saved" role="status">{autosaved && t.draftSaved}</span>
          </>
        )}
        facts={form.startDate ? [
          { label: t.logDate, value: formatLogDate(form.startDate, locale) }, { label: t.stardateLabel, value: agtStardate(form.startDate) },
        ] : []} />
      {!editable && <p className="admin-notice">{t.readOnlyLog}</p>}
      {proposing && <p className="admin-notice">{t.revisionNotice}</p>}
      {log?.status === 'published' && !proposing && editable && <p className="admin-notice">{t.managerEditNotice}</p>}
      {log && <LatestNote t={t} log={log} />}
      <div className="write-notices" role="status">
        {remarks.length > 0 && <ul className="admin-notice write-remarks">{remarks.map((remark) => <li key={remark.code}>{logErrorText(t, remark)}</li>)}</ul>}
      </div>
      <ActionBar t={t} label={t.editorActions} pinned={pinned} onPin={onPin} end={(
        <>
          <QuietButton icon={<XIcon />} label={t.editorClose} onClick={() => leavePage(close)} />
          {!proposing && editable && <QuietButton icon={<SaveIcon />} label={t.editorSave} main disabled={busy} onClick={saveNow} />}
        </>
      )}>
        <QuietButton icon={<ImagePlusIcon />} label={t.uploadImage} disabled={locked || imagesFull} onClick={() => setDialog('upload')} />
        <QuietButton icon={<LinkIcon />} label={t.linkImage} disabled={locked || imagesFull}
          onClick={() => change({ images: [...form.images, { url: '', caption: '', credit: '' }] })} />
        <ActionBarSpace />
      </ActionBar>
      <FormField label={t.fieldBody} error={errorOf('body')} help={formatTranslation(t.bodyCounter, { count: [...form.body].length, max: LOG_LIMITS.body })}>
        {(control) => (
          <textarea {...control} rows={14} required readOnly={locked} value={form.body} onChange={(event) => change({ body: event.target.value })} />
        )}
      </FormField>
      {form.images.map((image, index) => (
        <ImageFields key={index} t={t} image={image} number={index + 1} disabled={locked} errorOf={(part) => errorOf(`images.${index}.${part}`)}
          onChange={(next) => change({ images: form.images.map((other, at) => (at === index ? { ...other, ...next } : other)) })}
          onRemove={() => change({ images: form.images.filter((_, at) => at !== index) })} />
      ))}

      {dialog === 'details' && (
        <DetailsDialog t={t} title={t.logDetails} disabled={locked} onClose={() => setDialog(null)}>
          <div className="write-row">
            {text('startDate', { type: 'date', required: true })}
            {text('endDate', { type: 'date' })}
          </div>
          <div className="write-row">
            {choice('significance', SIGNIFICANCES)}
            {choice('eventType', EVENT_TYPES)}
          </div>
          <div className="write-row">
            {choice('galaxy', GALAXIES)}
            {text('region', { max: LOG_LIMITS.place })}
          </div>
          <div className="write-row">
            {text('system', { max: LOG_LIMITS.place })}
            {text('planet', { max: LOG_LIMITS.place })}
          </div>
          <div className="write-row">
            {text('coordinates', { max: 19, help: t.coordinatesHelp })}
            <TextField label={t.fieldPlanetIndex} type="number" min={0} max={MAX_PLANET_INDEX} help={t.planetIndexHelp} error={errorOf('planetIndex')}
              value={form.planetIndex ?? ''} onChange={(event) => change({ planetIndex: event.target.value === '' ? null : Number(event.target.value) })} />
          </div>
          {portal && <p className="write-portal">{t.portalAddress}<PortalAddress code={portal} /></p>}
          {text('reportingTraveller', {
            max: LOG_LIMITS.traveller, required: true, readOnly: !reviewer, help: reviewer ? t.reportingTravellerHelp : t.reportingTravellerFixed,
          })}
          {text('mentionedTravellers', { max: LOG_LIMITS.names, help: t.namesHelp })}
          {text('mentionedCivilizations', { max: LOG_LIMITS.names, help: t.namesHelp })}
          <FormField label={t.links} help={formatTranslation(t.linksHelp, { max: LOG_LIMITS.links })} error={linkError && logErrorText(t, linkError)}>
            {(control) => (
              <textarea {...control} rows={3} value={form.links.join('\n')} onChange={(event) => change({ links: event.target.value.split('\n') })} />
            )}
          </FormField>
        </DetailsDialog>
      )}
      {dialog === 'upload' && (
        <ImageDialog t={t} locale={locale} title={t.uploadImage} confirmLabel={t.uploadImage} maxBytes={maxImageBytes} onCancel={() => setDialog(null)}
          onDone={(upload, caption) => {
            change({ images: [...formRef.current.images, { url: upload.url, caption, credit: '' }] });
            setDialog(null);
          }} />
      )}
      {unsaved.dialog}
    </section>
  );
}

interface ImageFieldsProps {
  t: Translations;
  image: LogImage;
  number: number;
  disabled: boolean;
  errorOf: (part: keyof LogImage) => string | undefined;
  onChange: (image: Partial<LogImage>) => void;
  onRemove: () => void;
}

/** One image of the log. An uploaded one has no address to type. */
function ImageFields({ t, image, number, disabled, errorOf, onChange, onRemove }: ImageFieldsProps) {
  const uploaded = parseUploadUrl(image.url) !== null;
  return (
    <fieldset className="write-image" disabled={disabled}>
      <legend>{formatTranslation(t.fieldImage, { number })}</legend>
      {image.url && <SafeImage key={image.url} className="log-image" src={image.url} alt={image.caption} fallbackAlt={t.markdownImage} />}
      <div className="form-stack">
        {!uploaded && (
          <TextField label={t.fieldImageUrl} type="url" required maxLength={LOG_LIMITS.link} error={errorOf('url')} value={image.url}
            onChange={(event) => onChange({ url: event.target.value })} />
        )}
        {uploaded && errorOf('url') && <p className="field-error">{errorOf('url')}</p>}
        <TextField label={t.fieldCaption} maxLength={LOG_LIMITS.caption} error={errorOf('caption')} value={image.caption}
          onChange={(event) => onChange({ caption: event.target.value })} />
        <TextField label={t.fieldCredit} maxLength={LOG_LIMITS.caption} error={errorOf('credit')} value={image.credit}
          onChange={(event) => onChange({ credit: event.target.value })} />
        <div className="form-actions">
          <button type="button" className="button button-secondary" onClick={onRemove}>{t.removeImage}</button>
        </div>
      </div>
    </fieldset>
  );
}
