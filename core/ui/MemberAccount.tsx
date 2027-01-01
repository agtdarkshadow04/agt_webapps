import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { ApiError } from '../lib/client';
import { errorText, fieldErrorText } from '../lib/errors';
import { isHeld } from '../lib/leaving';
import { changeMemberPassword, memberSignOut, memberSignOutEverywhere } from '../lib/memberApi';
import { LOCAL, newPasswordError } from '../lib/members';
import type { MemberSession } from '../lib/members';
import type { CoreTranslations } from '../lib/translations';
import { ConfirmDialog, Dialog } from './Dialog';
import { UserIcon } from './Icons';
import { TextField } from './TextField';
import { usePageNotices } from './usePageNotices';

/** What the dialog says of a member whose account the Admin did not create. */
export interface OtherAccount {
  label: string;
  /** The label of the name they sign in with. */
  nameLabel: string;
  /** In place of the password form: where they change their password. */
  passwordNote: ReactNode;
}

interface MemberAccountProps {
  t: CoreTranslations;
  /** The id that the header's account button names in `aria-controls`. */
  id: string;
  /** Rendered for a visitor too, so that the message about a sign-out outlives the member's session. */
  member: MemberSession | null | undefined;
  open: boolean;
  onClose: () => void;
  /** The member after a change, or null once signed out. */
  onMember: (member: MemberSession | null) => void;
  roleName: (member: MemberSession) => string;
  /** The app has security levels (MEM-2), so the dialog shows the member's. */
  securityLevels: boolean;
  /** By `authSource`. */
  otherAccounts?: Record<string, OtherAccount>;
  /** The app's own links for the member, between the details and the password. */
  children?: ReactNode;
}

/** The member's account (MEM-8): who is signed in, their password, Sign out, and Sign out on all devices, which asks first (MEM-11). */
export function MemberAccount({ t, id, member, open, onClose, onMember, roleName, securityLevels, otherAccounts, children }: MemberAccountProps) {
  const [confirming, setConfirming] = useState(false);
  const [signOutError, setSignOutError] = useState('');
  const notices = usePageNotices();
  if (!member) return null;
  const other = member.authSource === LOCAL ? undefined : otherAccounts?.[member.authSource];

  const close = () => { setSignOutError(''); onClose(); };

  /** What the member writes on the page behind the dialog comes first: the page saves it or asks. */
  const afterWork = (go: () => void) => { if (isHeld(go)) close(); else go(); };

  async function signOut() {
    setSignOutError('');
    try {
      await memberSignOut();
      close();
      onMember(null);
      notices.show('success', t.signedOut);
    } catch (error) {
      setSignOutError(errorText(error, t));
    }
  }

  async function signOutEverywhere() {
    setConfirming(false);
    notices.clear();
    try {
      const all = await memberSignOutEverywhere();
      onMember(null);
      if (all) notices.show('success', t.signedOutEverywhere);
      else notices.show('error', t.signOutEverywhereEnded);
    } catch (error) {
      notices.show('error', errorText(error, t));
    }
  }

  if (confirming) {
    return (
      <ConfirmDialog title={t.signOutEverywhere} text={t.confirmSignOutEverywhere} confirmLabel={t.signOutEverywhere} cancelLabel={t.cancel}
        onConfirm={() => void signOutEverywhere()} onCancel={() => setConfirming(false)} />
    );
  }
  if (!open) return null;
  return (
    <Dialog t={t} id={id} title={t.accountTitle} eyebrow={t.signInEyebrow} icon={<UserIcon />} size="small" onClose={close}>
      <dl className="account-details">
        <div><dt>{t.accountDisplayName}</dt><dd>{member.displayName}</dd></div>
        <div><dt>{other?.nameLabel ?? t.usernameLabel}</dt><dd>{member.username}</dd></div>
        <div><dt>{t.accountRole}</dt><dd>{roleName(member)}</dd></div>
        {securityLevels && <div><dt>{t.accountSecurityLevel}</dt><dd>{t[`securityLevel.${member.securityLevel}`]}</dd></div>}
        <div><dt>{t.accountType}</dt><dd>{other?.label ?? t.localAccount}</dd></div>
      </dl>
      {children && <div className="account-links">{children}</div>}
      {member.authSource === LOCAL ? <PasswordForm t={t} onChanged={onMember} /> : other && <p className="field-help account-note">{other.passwordNote}</p>}
      {signOutError && <p className="error-note" role="alert">{signOutError}</p>}
      <div className="form-actions account-sign-out">
        <button className="button button-secondary" type="button" onClick={() => afterWork(() => void signOut())}>{t.signOut}</button>
        <button className="button button-secondary" type="button" onClick={() => afterWork(() => { close(); setConfirming(true); })}>{t.signOutEverywhere}</button>
      </div>
    </Dialog>
  );
}

function PasswordForm({ t, onChanged }: { t: CoreTranslations; onChanged: (member: MemberSession) => void }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [formError, setFormError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const labels: Record<string, string> = { currentPassword: t.currentPassword, password: t.newPassword };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const currentPassword = String(data.get('currentPassword') ?? '');
    const password = String(data.get('password') ?? '');
    setDone(false);
    setFormError('');
    // FE-6: the server's rule first; it stays the authority.
    const next: Record<string, string> = {};
    if (!currentPassword) next.currentPassword = fieldErrorText({ code: 'required', message: '' }, t.currentPassword, t);
    const problem = newPasswordError(password);
    if (problem) next.password = fieldErrorText(problem, t.newPassword, t);
    else if (password !== String(data.get('confirmation') ?? '')) next.confirmation = t.passwordsDiffer;
    setFields(next);
    if (Object.keys(next).length > 0) return;
    setBusy(true);
    try {
      const updated = await changeMemberPassword(currentPassword, password);
      form.reset();
      setDone(true);
      onChanged(updated);
    } catch (error) {
      if (error instanceof ApiError && error.fields?.length) {
        setFields(Object.fromEntries(error.fields.map((field) => [field.field, fieldErrorText(field, labels[field.field] ?? field.field, t)])));
      } else {
        setFormError(errorText(error, t));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h3 className="account-heading">{t.changePassword}</h3>
      <div role="status">{done && <p className="success-note">{t.passwordChanged}</p>}</div>
      {formError && <p className="error-note" role="alert">{formError}</p>}
      <form className="form-stack" noValidate onSubmit={(event) => void submit(event)}>
        <TextField label={t.currentPassword} name="currentPassword" type="password" autoComplete="current-password" required error={fields.currentPassword} />
        <TextField label={t.newPassword} name="password" type="password" autoComplete="new-password" required help={t.passwordHelp} error={fields.password} />
        <TextField label={t.confirmPassword} name="confirmation" type="password" autoComplete="new-password" required error={fields.confirmation} />
        <div className="form-actions">
          <button className="button button-secondary" type="submit" disabled={busy}>{busy ? t.changingPassword : t.changePassword}</button>
        </div>
      </form>
    </>
  );
}
