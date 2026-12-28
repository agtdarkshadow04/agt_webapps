import { useState } from 'react';
import type { FormEvent } from 'react';
import type { MemberSession } from '../lib/api';
import { Dialog } from '@agt/core/ui/Dialog';
import { ApiError } from '@agt/core/lib/client';
import { errorText, fieldErrorText } from '@agt/core/lib/errors';
import { changeMemberPassword, memberSignOut } from '../lib/memberApi';
import { newPasswordError } from '../lib/validation';
import type { Translations } from '../translations';
import { pageHref } from '../lib/pages';
import { NavLink } from '@agt/core/ui/NavLink';
import { TextField } from '@agt/core/ui/TextField';
import { UserIcon } from '@agt/core/ui/Icons';

interface AccountDialogProps {
  member: MemberSession;
  translations: Translations;
  onClose: () => void;
  onChanged: (member: MemberSession) => void;
  onSignedOut: () => void;
  /** Sign out on all devices (MEM-11): App asks first, in a confirmation that replaces this dialog. */
  onSignOutEverywhere: () => void;
  /** AGT IAM's address, for an AGT member's password link (IAM-10). */
  iamUrl?: string;
  /** Opens My images (UPL-5); absent while `uploads.membersManage` is off or the member does not write. */
  onMyImages?: () => void;
}

/**
 * The member's account (MEM-8, IAM-10): who is signed in, the password change for local members, Sign out and Sign
 * out on all devices (MEM-11).
 */
export function AccountDialog({ member, translations: t, onClose, onChanged, onSignedOut, onSignOutEverywhere, iamUrl, onMyImages }: AccountDialogProps) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [formError, setFormError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [signOutError, setSignOutError] = useState('');
  const labels: Record<string, string> = { currentPassword: t.currentPassword, password: t.newPassword };

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const currentPassword = String(data.get('currentPassword') ?? '');
    const password = String(data.get('password') ?? '');
    const confirmation = String(data.get('confirmation') ?? '');
    setDone(false);
    setFormError('');
    // FE-6: the server's rule first; it stays the authority.
    const next: Record<string, string> = {};
    if (!currentPassword) next.currentPassword = fieldErrorText({ code: 'required', message: '' }, t.currentPassword, t);
    const problem = newPasswordError(password);
    if (problem) next.password = fieldErrorText(problem, t.newPassword, t);
    else if (password !== confirmation) next.confirmation = t.passwordsDiffer;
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

  async function signOut() {
    setSignOutError('');
    try {
      await memberSignOut();
      onSignedOut();
    } catch (error) {
      setSignOutError(errorText(error, t));
    }
  }

  return (
    <Dialog t={t} id="account-dialog" title={t.accountTitle} eyebrow={t.signInEyebrow} icon={<UserIcon />} size="small" onClose={onClose}>
      <dl className="account-details">
        <div><dt>{t.accountDisplayName}</dt><dd>{member.displayName}</dd></div>
        <div><dt>{member.authSource === 'agt_iam' ? t.travellerNameLabel : t.usernameLabel}</dt><dd>{member.username}</dd></div>
        <div><dt>{t.accountRole}</dt><dd>{t[`role.${member.role}`]}</dd></div>
        <div><dt>{t.accountSecurityLevel}</dt><dd>{t[`securityLevel.${member.securityLevel}`]}</dd></div>
        <div><dt>{t.accountType}</dt><dd>{member.authSource === 'agt_iam' ? t.agtAccount : t.localAccount}</dd></div>
      </dl>
      {onMyImages && (
        <p className="account-links">
          <NavLink href={pageHref('images')} onNavigate={onMyImages}>{t.myImages}</NavLink>
        </p>
      )}
      {member.authSource === 'local' ? (
        <>
          <h3 className="account-heading">{t.changePassword}</h3>
          <div role="status">{done && <p className="success-note">{t.passwordChanged}</p>}</div>
          {formError && <p className="error-note" role="alert">{formError}</p>}
          <form className="account-form" noValidate onSubmit={(event) => void changePassword(event)}>
            <TextField label={t.currentPassword} name="currentPassword" type="password" autoComplete="current-password" required error={fields.currentPassword} />
            <TextField label={t.newPassword} name="password" type="password" autoComplete="new-password" required help={t.passwordHelp} error={fields.password} />
            <TextField label={t.confirmPassword} name="confirmation" type="password" autoComplete="new-password" required error={fields.confirmation} />
            <div className="form-actions">
              <button className="button button-secondary" type="submit" disabled={busy}>{busy ? t.changingPassword : t.changePassword}</button>
            </div>
          </form>
        </>
      ) : (
        <p className="field-help account-note">
          {t.agtPasswordNote}
          {iamUrl && <> <a href={iamUrl} target="_blank" rel="noopener noreferrer">{t.iamChangePassword}</a></>}
        </p>
      )}
      {signOutError && <p className="error-note" role="alert">{signOutError}</p>}
      <div className="form-actions account-sign-out">
        <button className="button button-secondary" type="button" onClick={() => void signOut()}>{t.signOut}</button>
        <button className="button button-secondary" type="button" onClick={onSignOutEverywhere}>{t.signOutEverywhere}</button>
      </div>
    </Dialog>
  );
}
