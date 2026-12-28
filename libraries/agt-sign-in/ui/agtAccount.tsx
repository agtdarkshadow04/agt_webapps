/** AGT accounts on the public pages (IAM-10): signing in with one, and what the account dialog says of it. */
import { errorsOf } from '@agt/core/lib/validation';
import type { OtherAccount } from '@agt/core/ui/MemberAccount';
import type { SignInAccount } from '@agt/core/ui/SignInPage';
import { AGT_ACCOUNT, iamCredentialError, signInWithAgt } from '../lib/agtSignIn';
import type { AgtSignInTranslations } from '../lib/translations';

/** `iamUrl` is AGT IAM's address, where members change or reset their password. */
const iamLink = (iamUrl: string | null, text: string) => iamUrl && <a href={iamUrl} target="_blank" rel="noopener noreferrer">{text}</a>;

/** For the `SignInPage`, while AGT sign-in is available. */
export const agtSignIn = (t: AgtSignInTranslations, iamUrl: string | null): SignInAccount => ({
  source: AGT_ACCOUNT,
  label: t.agtAccount,
  text: t.signInAgtText,
  name: { field: 'travellerName', label: t.travellerNameLabel },
  check: (name, password) => errorsOf(iamCredentialError(name, 'travellerName'), iamCredentialError(password, 'password')),
  signIn: signInWithAgt,
  note: iamLink(iamUrl, t.iamResetPassword),
});

/** For `MemberAccount`. */
export const agtAccounts = (t: AgtSignInTranslations, iamUrl: string | null): Record<string, OtherAccount> => ({
  [AGT_ACCOUNT]: { label: t.agtAccount, nameLabel: t.travellerNameLabel, passwordNote: <>{t.agtPasswordNote} {iamLink(iamUrl, t.iamChangePassword)}</> },
});
