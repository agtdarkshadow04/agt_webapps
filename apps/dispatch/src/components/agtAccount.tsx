/** AGT accounts on the public pages (IAM-10): signing in with one, and what the account dialog says of it. */
import type { MemberSession } from '@agt/core/lib/members';
import { apiRequest } from '@agt/core/lib/client';
import { errorsOf } from '@agt/core/lib/validation';
import type { OtherAccount } from '@agt/core/ui/MemberAccount';
import type { SignInAccount } from '@agt/core/ui/SignInPage';
import type { Translations } from '../translations';
import { iamCredentialError } from '../lib/validation';

const AGT = 'agt_iam';

/** The Traveller Name and password go to AGT IAM unchanged (IAM-6): never trimmed. */
const signIn = (travellerName: string, password: string, rememberMe: boolean) =>
  apiRequest<MemberSession>('/api/member/iam/login', { method: 'POST', json: { travellerName, password, rememberMe } });

/** `iamUrl` is AGT IAM's address, where members change or reset their password. */
const iamLink = (iamUrl: string | null, text: string) => iamUrl && <a href={iamUrl} target="_blank" rel="noopener noreferrer">{text}</a>;

export const agtSignIn = (t: Translations, iamUrl: string | null): SignInAccount => ({
  source: AGT,
  label: t.agtAccount,
  text: t.signInAgtText,
  name: { field: 'travellerName', label: t.travellerNameLabel },
  check: (name, password) => errorsOf(iamCredentialError(name, 'travellerName'), iamCredentialError(password, 'password')),
  signIn,
  note: iamLink(iamUrl, t.iamResetPassword),
});

export const agtAccounts = (t: Translations, iamUrl: string | null): Record<string, OtherAccount> => ({
  [AGT]: { label: t.agtAccount, nameLabel: t.travellerNameLabel, passwordNote: <>{t.agtPasswordNote} {iamLink(iamUrl, t.iamChangePassword)}</> },
});
