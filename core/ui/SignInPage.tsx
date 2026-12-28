import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { ApiError } from '../lib/client';
import { coreFieldError, errorText, fieldErrorText } from '../lib/errors';
import type { FieldError } from '../lib/errors';
import { memberSignIn } from '../lib/memberApi';
import { LOCAL, MEMBER_LIMITS } from '../lib/members';
import type { MemberSession } from '../lib/members';
import { formatTranslation } from '../lib/translations';
import type { CoreTranslations } from '../lib/translations';
import { errorsOf } from '../lib/validation';
import { TextField } from './TextField';
import { TitleBar } from './TitleBar';

/** A kind of account to sign in with: its name and password, and who checks them. */
export interface SignInAccount {
  /** The `authSource` of its members. */
  source: string;
  label: string;
  /** Who has such an account, above the form. */
  text: string;
  /** The name's field in the server's errors, and its label. */
  name: { field: string; label: string };
  /** The server's rules, checked first (FE-6). */
  check: (name: string, password: string) => FieldError[];
  signIn: (name: string, password: string, rememberMe: boolean) => Promise<MemberSession>;
  passwordMaxLength?: number;
  /** Below the form, such as where to reset the password. */
  note?: ReactNode;
}

interface SignInPageProps {
  t: CoreTranslations;
  productName: string;
  /** Remember me is on (MEM-11): offer Keep me signed in on this device. */
  rememberMe: boolean;
  /** The kinds of account besides the ones the Admin creates; with any, the member chooses. */
  otherAccounts?: SignInAccount[];
  onSignedIn: (member: MemberSession) => void;
}

type Errors = { form: string; fields: Record<string, string> };
const noErrors: Errors = { form: '', fields: {} };

/** The sign-in page of members (MEM-8). There is no registration: the Admin creates the local accounts. */
export function SignInPage({ t, productName, rememberMe, otherAccounts = [], onSignedIn }: SignInPageProps) {
  const [source, setSource] = useState(LOCAL);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Errors>(noErrors);
  const local: SignInAccount = {
    source: LOCAL,
    label: t.localAccount,
    text: formatTranslation(t.signInText, { productName }),
    name: { field: 'username', label: t.usernameLabel },
    check: (name, password) => errorsOf(
      name.trim() ? null : coreFieldError('username', 'required', 'The username'),
      password ? null : coreFieldError('password', 'required', 'The password'),
    ),
    signIn: memberSignIn,
    passwordMaxLength: MEMBER_LIMITS.password.max,
  };
  const accounts = [local, ...otherAccounts];
  const account = accounts.find((item) => item.source === source) ?? local;
  const labels: Record<string, string> = { [account.name.field]: account.name.label, password: t.passwordLabel };
  const showFields = (problems: FieldError[]) => setErrors({
    form: '', fields: Object.fromEntries(problems.map((problem) => [problem.field, fieldErrorText(problem, labels[problem.field] ?? problem.field, t)])),
  });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = String(data.get('name') ?? '');
    const password = String(data.get('password') ?? '');
    const problems = account.check(name, password);
    if (problems.length > 0) { showFields(problems); return; }
    setErrors(noErrors);
    setBusy(true);
    try {
      onSignedIn(await account.signIn(name, password, rememberMe && data.get('rememberMe') === 'on'));
    } catch (error) {
      if (error instanceof ApiError && error.fields?.length) showFields(error.fields);
      else setErrors({ form: errorText(error, t), fields: {} });
      setBusy(false);
    }
  }

  return (
    <section className="sign-in-page" aria-labelledby="sign-in-title">
      <TitleBar id="sign-in-title" title={t.signIn} />
      <p>{account.text}</p>
      {accounts.length > 1 && (
        <fieldset className="choice-group">
          <legend>{t.signInMethods}</legend>
          {accounts.map((item) => (
            <label key={item.source} className="check-field">
              <input type="radio" name="method" value={item.source} checked={item === account}
                onChange={() => { setSource(item.source); setErrors(noErrors); }} />
              <span>{item.label}</span>
            </label>
          ))}
        </fieldset>
      )}
      {errors.form && <p className="error-note" role="alert">{errors.form}</p>}
      <form key={account.source} className="form-stack" noValidate onSubmit={(event) => void submit(event)}>
        <TextField label={account.name.label} name="name" autoComplete="username" autoCapitalize="none" required
          error={errors.fields[account.name.field]} />
        <TextField label={t.passwordLabel} name="password" type="password" autoComplete="current-password"
          maxLength={account.passwordMaxLength} required error={errors.fields.password} />
        {/* Unchecked whenever the page opens, and never kept between visits (MEM-11). */}
        {rememberMe && (
          <div className="text-field">
            <label className="check-field">
              <input type="checkbox" name="rememberMe" aria-describedby="remember-me-help" />
              <span>{t.rememberMe}</span>
            </label>
            <p id="remember-me-help" className="field-help">{t.rememberMeHelp}</p>
          </div>
        )}
        <div className="form-actions">
          <button className="button button-primary" type="submit" disabled={busy}>{busy ? t.signingIn : t.signIn}</button>
        </div>
      </form>
      {account.note && <p>{account.note}</p>}
    </section>
  );
}
