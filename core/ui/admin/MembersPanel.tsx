import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, apiRequest } from '../../lib/client';
import type { FieldError } from '../../lib/errors';
import { LOCAL, SECURITY_LEVELS, displayNameError, memberUsernameError, newPasswordError } from '../../lib/members';
import type { AdminMember, MemberRole, SecurityLevel } from '../../lib/members';
import { formatTranslation } from '../../lib/translations';
import { errorsOf } from '../../lib/validation';
import { Chip } from '../Chip';
import { ConfirmDialog } from '../Dialog';
import { usePageNotices } from '../usePageNotices';
import { errorMessage, fieldMessage, useAdmin } from './context';
import type { AdminContextValue } from './context';

const PAGE_SIZE = 50;

/** The app's part of the tab. It is shown only for an app that has members. */
const membersOf = ({ definition }: AdminContextValue) => definition.members!;

/**
 * The Members tab (MEM-7): local members are created here; those of another way to sign in are only activated,
 * deactivated, signed out or deleted. Sign out ends a member's sessions without deactivating them (MEM-11).
 */
export function MembersPanel() {
  const admin = useAdmin();
  const { t, pt } = admin;
  const texts = membersOf(admin).texts(t);
  const [members, setMembers] = useState<AdminMember[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  // The query of the last search, which nextCursor belongs to: Load more uses it, not the text being typed.
  const [searched, setSearched] = useState('');
  const notices = usePageNotices();
  const [deleting, setDeleting] = useState<AdminMember | null>(null);
  const [signingOut, setSigningOut] = useState<AdminMember | null>(null);
  const labels: Record<string, string> = {
    username: t.username, displayName: pt.accountDisplayName, password: t.password, role: pt.accountRole, securityLevel: pt.accountSecurityLevel,
  };
  const fieldText = (error: FieldError) => fieldMessage(error, labels[error.field] ?? error.field, admin);

  const load = useCallback(async (q: string, cursor: string | null) => {
    const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
    if (q.trim()) params.set('q', q.trim());
    if (cursor) params.set('cursor', cursor);
    try {
      const page = await apiRequest<{ items: AdminMember[]; nextCursor: string | null }>(`/api/admin/members?${params.toString()}`);
      setMembers((current) => (cursor ? [...current, ...page.items] : page.items));
      setNextCursor(page.nextCursor);
    } catch (error) {
      notices.show('error', errorMessage(error, admin));
    }
  }, []);

  useEffect(() => {
    void load('', null);
  }, [load]);

  const replaced = (member: AdminMember) => setMembers((current) => current.map((item) => (item.id === member.id ? member : item)));

  const remove = async (member: AdminMember) => {
    setDeleting(null);
    try {
      await apiRequest(`/api/admin/members/${member.id}`, { method: 'DELETE' });
      setMembers((current) => current.filter((item) => item.id !== member.id));
      notices.show('success', t.memberDeleted);
    } catch (error) {
      notices.show('error', errorMessage(error, admin));
    }
  };

  const signOut = async (member: AdminMember) => {
    setSigningOut(null);
    try {
      await apiRequest(`/api/admin/members/${member.id}/logout`, { method: 'POST' });
      notices.show('success', formatTranslation(t.memberSignedOut, { name: member.displayName }));
    } catch (error) {
      notices.show('error', errorMessage(error, admin));
    }
  };

  return (
    <div className="admin-stack">
      <section className="admin-panel" aria-labelledby="members-title">
        <h2 id="members-title">{t.tabMembers}</h2>
        <p>{texts.intro}</p>
        <form className="admin-toolbar" role="search" onSubmit={(event) => { event.preventDefault(); setSearched(query); void load(query, null); }}>
          <label className="field">
            <span>{t.membersSearch}</span>
            <input type="search" value={query} maxLength={100} onChange={(change) => setQuery(change.target.value)} />
          </label>
          <button className="button button-secondary" type="submit">{t.logSearch}</button>
        </form>
        {members.length === 0 ? <p className="empty-note">{t.membersEmpty}</p> : (
          <ul className="member-list">
            {members.map((member) => (
              <MemberRow key={member.id} member={member} fieldText={fieldText}
                onSaved={(updated, text) => { replaced(updated); notices.show('success', text); }}
                onDelete={() => setDeleting(member)} onSignOut={() => setSigningOut(member)} />
            ))}
          </ul>
        )}
        {nextCursor && (
          <div className="admin-toolbar">
            <button className="button button-secondary" type="button" onClick={() => void load(searched, nextCursor)}>{t.membersLoadMore}</button>
          </div>
        )}
      </section>

      <CreateMember fieldText={fieldText} onCreated={(member) => {
        setMembers((current) => [member, ...current]);
        notices.show('success', formatTranslation(t.memberCreated, { name: member.username }));
      }} />

      {deleting && (
        <ConfirmDialog
          title={t.confirmDeleteTitle}
          text={formatTranslation(texts.confirmDelete, { name: deleting.displayName })}
          confirmLabel={t.deleteMember}
          cancelLabel={t.cancel}
          onConfirm={() => void remove(deleting)}
          onCancel={() => setDeleting(null)}
        />
      )}

      {signingOut && (
        <ConfirmDialog
          title={t.confirmSignOutMemberTitle}
          text={formatTranslation(t.confirmSignOutMember, { name: signingOut.displayName })}
          confirmLabel={pt.signOutEverywhere}
          cancelLabel={t.cancel}
          tone="primary"
          onConfirm={() => void signOut(signingOut)}
          onCancel={() => setSigningOut(null)}
        />
      )}
    </div>
  );
}

function RoleSelect({ value, onChange, disabled }: { value: MemberRole; onChange: (role: MemberRole) => void; disabled?: boolean }) {
  const admin = useAdmin();
  const { roles, roleName } = membersOf(admin);
  return (
    <label className="field">
      <span>{admin.pt.accountRole}</span>
      <select value={value} disabled={disabled} onChange={(change) => onChange(change.target.value as MemberRole)}>
        {roles.map((role) => <option key={role} value={role}>{roleName(role, admin.pt)}</option>)}
      </select>
    </label>
  );
}

function LevelSelect({ value, onChange, disabled }: { value: SecurityLevel; onChange: (level: SecurityLevel) => void; disabled?: boolean }) {
  const admin = useAdmin();
  const { pt } = admin;
  const { securityLevels, texts } = membersOf(admin);
  const help = texts(admin.t).securityLevelHelp;
  if (!securityLevels) return null;
  return (
    <label className="field">
      <span>{pt.accountSecurityLevel}</span>
      <select value={value} disabled={disabled} onChange={(change) => onChange(Number(change.target.value) as SecurityLevel)}>
        {SECURITY_LEVELS.map((level) => <option key={level} value={level}>{`${level} · ${pt[`securityLevel.${level}`]}`}</option>)}
      </select>
      {help && <small className="field-help">{help}</small>}
    </label>
  );
}

/** One member: details, and the forms the Admin may use on them. */
function MemberRow({ member, fieldText, onSaved, onDelete, onSignOut }: {
  member: AdminMember;
  fieldText: (error: FieldError) => string;
  onSaved: (member: AdminMember, text: string) => void;
  onDelete: () => void;
  onSignOut: () => void;
}) {
  const admin = useAdmin();
  const { t, pt } = admin;
  const { roleName, securityLevels, otherAccounts } = membersOf(admin);
  const local = member.authSource === LOCAL;
  const other = otherAccounts?.[member.authSource];
  const [username, setUsername] = useState(member.username);
  const [displayName, setDisplayName] = useState(member.displayName);
  const [role, setRole] = useState<MemberRole>(member.role);
  const [securityLevel, setSecurityLevel] = useState<SecurityLevel>(member.securityLevel);
  const [isActive, setIsActive] = useState(member.isActive);
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');

  const fail = (error: unknown) => {
    if (error instanceof ApiError && error.fields?.length) setErrors(Object.fromEntries(error.fields.map((field) => [field.field, fieldText(field)])));
    else setFormError(errorMessage(error, admin));
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setErrors({});
    setFormError('');
    const problems = local ? errorsOf(memberUsernameError(username), displayNameError(displayName)) : [];
    if (problems.length > 0) { setErrors(Object.fromEntries(problems.map((problem) => [problem.field, fieldText(problem)]))); return; }
    try {
      const result = await apiRequest<{ member: AdminMember }>(`/api/admin/members/${member.id}`, {
        method: 'PUT', json: { ...(local ? { username } : {}), displayName, role, isActive, ...(securityLevels ? { securityLevel } : {}) },
      });
      setUsername(result.member.username);
      onSaved(result.member, t.memberSaved);
    } catch (error) {
      fail(error);
    }
  };

  const setNewPassword = async (event: FormEvent) => {
    event.preventDefault();
    setErrors({});
    setFormError('');
    const problem = newPasswordError(password);
    if (problem) { setErrors({ password: fieldText(problem) }); return; }
    try {
      const updated = await apiRequest<AdminMember>(`/api/admin/members/${member.id}/password`, { method: 'POST', json: { password } });
      setPassword('');
      onSaved(updated, t.memberPasswordSet);
    } catch (error) {
      fail(error);
    }
  };

  return (
    <li className="member-row">
      <div className="member-summary">
        <strong>{member.displayName}</strong>
        <span className="member-meta">
          {[
            member.username, roleName(member.role, pt), ...(securityLevels ? [formatTranslation(t.memberLevelShort, { level: member.securityLevel })] : []),
            local ? t.memberLocal : other?.label(t) ?? member.authSource, '',
          ].join(' · ')}
          <Chip tone={member.isActive ? 'success' : 'danger'}>{member.isActive ? t.memberActive : t.memberInactive}</Chip>
        </span>
        {other?.details && <span className="field-help">{other.details(member, t)}</span>}
      </div>
      <details>
        <summary>{formatTranslation(t.editMember, { name: member.displayName })}</summary>
        {other && <p className="field-help">{other.managedNote(t)}</p>}
        {formError && <p className="error-note" role="alert">{formError}</p>}
        <form className="member-form" onSubmit={(event) => void save(event)}>
          {local && (
            <label className="field">
              <span>{t.username}</span>
              <input value={username} autoComplete="off" autoCapitalize="none" aria-invalid={errors.username ? true : undefined}
                onChange={(change) => setUsername(change.target.value)} />
              <small className="field-help">{t.memberUsernameHelp}</small>
              {errors.username && <small className="field-error">{errors.username}</small>}
            </label>
          )}
          {local && (
            <label className="field">
              <span>{pt.accountDisplayName}</span>
              <input value={displayName} aria-invalid={errors.displayName ? true : undefined}
                onChange={(change) => setDisplayName(change.target.value)} />
              {errors.displayName && <small className="field-error">{errors.displayName}</small>}
            </label>
          )}
          <RoleSelect value={role} onChange={setRole} disabled={!local} />
          <LevelSelect value={securityLevel} onChange={setSecurityLevel} disabled={!local} />
          <label className="check-field">
            <input type="checkbox" checked={isActive} onChange={(change) => setIsActive(change.target.checked)} />
            {t.memberActiveLabel}
          </label>
          <div className="admin-toolbar">
            <button className="button button-primary" type="submit">{t.saveMember}</button>
          </div>
        </form>
        {local && (
          <form className="member-form" onSubmit={(event) => void setNewPassword(event)}>
            <label className="field">
              <span>{t.password}</span>
              <input type="password" value={password} autoComplete="new-password" aria-invalid={errors.password ? true : undefined}
                onChange={(change) => setPassword(change.target.value)} />
              <small className="field-help">{t.memberPasswordHelp}</small>
              {errors.password && <small className="field-error">{errors.password}</small>}
            </label>
            <div className="admin-toolbar">
              <button className="button button-secondary" type="submit">{t.setPassword}</button>
            </div>
          </form>
        )}
        <div className="admin-toolbar">
          <button className="button button-secondary" type="button" onClick={onSignOut}>{pt.signOutEverywhere}</button>
          <button className="button danger" type="button" onClick={onDelete}>{t.deleteMember}</button>
        </div>
      </details>
    </li>
  );
}

/** Creates a local member (MEM-7) with their first password. They start with the least powerful role. */
function CreateMember({ fieldText, onCreated }: { fieldText: (error: FieldError) => string; onCreated: (member: AdminMember) => void }) {
  const admin = useAdmin();
  const { t, pt } = admin;
  const { roles, securityLevels, texts } = membersOf(admin);
  const empty = { username: '', displayName: '', role: roles[0], securityLevel: 0 as SecurityLevel, password: '' };
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    // FE-6: the server's rules first.
    const problems = errorsOf(memberUsernameError(form.username), displayNameError(form.displayName), newPasswordError(form.password));
    setErrors(Object.fromEntries(problems.map((problem) => [problem.field, fieldText(problem)])));
    if (problems.length > 0) return;
    const { securityLevel, ...given } = form;
    try {
      const result = await apiRequest<{ member: AdminMember }>('/api/admin/members', { method: 'POST', json: { ...given, ...(securityLevels ? { securityLevel } : {}) } });
      setForm(empty);
      onCreated(result.member);
    } catch (error) {
      if (error instanceof ApiError && error.fields?.length) setErrors(Object.fromEntries(error.fields.map((field) => [field.field, fieldText(field)])));
      else setFormError(errorMessage(error, admin));
    }
  };

  const input = (name: 'username' | 'displayName' | 'password', label: string, extra: { type?: string; help?: string; autoComplete?: string } = {}) => (
    <label className="field">
      <span>{label}</span>
      <input name={name} type={extra.type ?? 'text'} value={form[name]} autoComplete={extra.autoComplete ?? 'off'}
        aria-invalid={errors[name] ? true : undefined} onChange={(change) => setForm({ ...form, [name]: change.target.value })} />
      {extra.help && <small className="field-help">{extra.help}</small>}
      {errors[name] && <small className="field-error">{errors[name]}</small>}
    </label>
  );

  return (
    <section className="admin-panel" aria-labelledby="create-member-title">
      <h2 id="create-member-title">{t.createMember}</h2>
      {formError && <p className="error-note" role="alert">{formError}</p>}
      <form className="member-form" noValidate onSubmit={(event) => void submit(event)}>
        {input('username', t.username)}
        {input('displayName', pt.accountDisplayName, { help: texts(t).displayNameHelp })}
        <RoleSelect value={form.role} onChange={(role) => setForm({ ...form, role })} />
        <LevelSelect value={form.securityLevel} onChange={(securityLevel) => setForm({ ...form, securityLevel })} />
        {input('password', t.password, { type: 'password', help: t.memberPasswordHelp, autoComplete: 'new-password' })}
        <div className="admin-toolbar">
          <button className="button button-primary" type="submit">{t.createMember}</button>
        </div>
      </form>
    </section>
  );
}
