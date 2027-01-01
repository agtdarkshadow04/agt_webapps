import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError } from '@agt/core/lib/client';
import { formatTimestamp, localInputToUtcIso, utcIsoToLocalInput } from '@agt/core/lib/datetime';
import { formatTranslation } from '@agt/core/lib/translations';
import { errorMessage, fieldMessage } from '@agt/core/ui/admin/context';
import { ConfirmDialog, Dialog } from '@agt/core/ui/Dialog';
import { TextField } from '@agt/core/ui/TextField';
import { usePageNotices } from '@agt/core/ui/usePageNotices';
import { deleteSeason, listSeasons, saveSeason } from '../lib/adminApi';
import type { FieldError } from '../lib/errors';
import { SEASON_NAME_MAX, checkSeason } from '../lib/seasons';
import type { AdminSeason } from '../lib/seasons';
import { useApp } from './useApp';

/** The form of a season. The times are entered in the time zone of the display settings. */
function SeasonDialog({ season, onClose, onSaved }: { season: AdminSeason | null; onClose: () => void; onSaved: (name: string) => void }) {
  const admin = useApp();
  const { t, pt, timeZone, timeZoneOffset } = admin;
  const first = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(season?.name ?? '');
  const [startsAt, setStartsAt] = useState(season?.startsAt ?? '');
  const [endsAt, setEndsAt] = useState(season?.endsAt ?? '');
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const status = season?.status ?? 'upcoming';

  async function save(event: FormEvent) {
    event.preventDefault();
    const { season: content, errors: found } = checkSeason({ name, startsAt, endsAt });
    setErrors(found);
    setFailure('');
    if (found.length > 0) return;
    setBusy(true);
    try {
      await saveSeason(season, content);
      onSaved(content.name);
    } catch (error) {
      if (error instanceof ApiError && error.fields?.length) setErrors(error.fields as FieldError[]);
      else setFailure(errorMessage(error, admin));
      setBusy(false);
    }
  }

  const errorOf = (field: string, label: string) => {
    const error = errors.find((entry) => entry.field === field);
    return error && fieldMessage(error, label, admin);
  };
  const time = (field: 'startsAt' | 'endsAt', label: string, value: string, set: (value: string) => void, locked: boolean) => (
    <TextField label={label} type="datetime-local" required disabled={locked} error={errorOf(field, label)} defaultValue={utcIsoToLocalInput(value, timeZoneOffset)}
      onChange={(input) => set(localInputToUtcIso(input.target.value, timeZoneOffset) ?? '')} />
  );
  return (
    <Dialog t={pt} id="season-dialog" title={season ? formatTranslation(t.editMember, { name: season.name }) : t.newSeason} size="medium" onClose={onClose} initialFocus={first} busy={busy}>
      <form className="form-stack" noValidate onSubmit={(event) => void save(event)}>
        {failure && <p className="error-note" role="alert">{failure}</p>}
        {status !== 'upcoming' && <p className="admin-notice">{status === 'running' ? t.seasonRunningNote : t.seasonFinishedNote}</p>}
        <TextField ref={first} label={t.seasonName} required autoComplete="off" maxLength={SEASON_NAME_MAX} error={errorOf('name', t.seasonName)} value={name} onChange={(input) => setName(input.target.value)} />
        {time('startsAt', t.seasonStart, startsAt, setStartsAt, status !== 'upcoming')}
        {time('endsAt', t.seasonEnd, endsAt, setEndsAt, status === 'finished')}
        <p className="field-help">{formatTranslation(t.seasonTimesHelp, { timeZone })}</p>
        <div className="form-actions">
          <button type="button" className="button button-secondary" disabled={busy} onClick={onClose}>{t.cancel}</button>
          <button type="submit" className="button button-primary" disabled={busy}>{t.saveMember}</button>
        </div>
      </form>
    </Dialog>
  );
}

/** The ranked seasons, the latest first. */
export function SeasonsSection() {
  const admin = useApp();
  const { t, pt, locale, timeZoneOffset } = admin;
  const [seasons, setSeasons] = useState<AdminSeason[] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  /** The season whose form is open; `season` is null for a new one. */
  const [editing, setEditing] = useState<{ season: AdminSeason | null } | null>(null);
  const [deleting, setDeleting] = useState<AdminSeason | null>(null);
  const notices = usePageNotices();

  const load = async (signal?: AbortSignal) => {
    try {
      setSeasons(await listSeasons(signal));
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

  async function remove(season: AdminSeason) {
    setDeleting(null);
    notices.clear();
    try {
      await deleteSeason(season);
      notices.show('success', formatTranslation(t.seasonDeleted, { name: season.name }));
    } catch (error) {
      notices.show('error', errorMessage(error, admin));
    }
    await load();
  }

  const shownTime = (at: string) => <time dateTime={at}>{formatTimestamp(at, locale, timeZoneOffset)}</time>;
  return (
    <section className="admin-panel" aria-labelledby="seasons-title">
      <h2 id="seasons-title">{t.seasons}</h2>
      <p>{t.seasonsIntro}</p>
      <div className="form-actions">
        <button type="button" className="button button-primary" onClick={() => { notices.clear(); setEditing({ season: null }); }}>{t.newSeason}</button>
      </div>
      {failure !== null && <p className="error-note" role="alert">{errorMessage(failure, admin)}</p>}
      {!seasons && failure === null && <p className="loading-note" role="status">{t.loading}</p>}
      {seasons?.length === 0 && <p className="empty-note">{t.noSeasons}</p>}
      {seasons && seasons.length > 0 && (
        <ul className="member-list">
          {seasons.map((season) => (
            <li key={season.id} className="member-row">
              <div className="member-summary">
                <strong>{season.name}</strong>
                <span className="member-meta">{t[`season.${season.status}`]} · {shownTime(season.startsAt)} – {shownTime(season.endsAt)}</span>
              </div>
              <div className="form-actions">
                <button type="button" className="button button-secondary" aria-label={`${pt.edit}: ${season.name}`} onClick={() => { notices.clear(); setEditing({ season }); }}>{pt.edit}</button>
                {season.status === 'upcoming' && (
                  <button type="button" className="button button-secondary" aria-label={`${t.deleteMember}: ${season.name}`} onClick={() => setDeleting(season)}>{t.deleteMember}</button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <SeasonDialog season={editing.season} onClose={() => setEditing(null)}
          onSaved={(name) => { setEditing(null); notices.show('success', formatTranslation(t.seasonSaved, { name })); void load(); }} />
      )}
      {deleting && (
        <ConfirmDialog title={formatTranslation(t.deleteSeason, { name: deleting.name })} text={t.deleteSeasonText} confirmLabel={t.deleteMember} cancelLabel={t.cancel}
          onConfirm={() => void remove(deleting)} onCancel={() => setDeleting(null)} />
      )}
    </section>
  );
}
