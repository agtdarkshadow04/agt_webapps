/** AGT sign-in (spec §9.5) as the API shows it, and the rule of its fields, shared by the browser and the server. */
import { apiRequest } from '@agt/core/lib/client';
import { coreFieldError } from '@agt/core/lib/errors';
import type { CoreFieldCode, FieldError } from '@agt/core/lib/errors';
import type { MemberSession } from '@agt/core/lib/members';
import { lengthOf } from '@agt/core/lib/validation';

/** The `authSource` of members who sign in with their AGT account. */
export const AGT_ACCOUNT = 'agt_iam';

/** What the public pages need (IAM-1): `signIn` while it is available; `url` is AGT IAM's address then (IAM-10). */
export interface PublicAgtSignIn { signIn: boolean; url?: string }

/** Its status for the Admin (IAM-1). */
export interface IamStatus {
  enabled: boolean;
  available: boolean;
  missing: ('baseUrl' | 'appId' | 'apiKey')[];
}

/** What it adds to a member as the Admin sees them (IAM-7); null for every other member. */
export interface AgtMemberFields {
  agtTravellerId: string | null;
  iamPermission: string | null;
}

/** AGT IAM's longest Traveller Name and password (IAM-6). */
const CREDENTIAL_MAX = 42;

/**
 * A Traveller Name or password (IAM-6): 1–42 code points, no control characters (so no CR or LF). Never trimmed: the
 * values go to AGT IAM unchanged.
 */
export function iamCredentialError(value: string, field: 'travellerName' | 'password'): FieldError<CoreFieldCode> | null {
  const label = field === 'travellerName' ? 'The Traveller Name' : 'The password';
  if (!value) return coreFieldError(field, 'required', label);
  if (lengthOf(value) > CREDENTIAL_MAX) return coreFieldError(field, 'too_long', label, { max: CREDENTIAL_MAX });
  if (/\p{Cc}/u.test(value)) return coreFieldError(field, 'invalid_format', label);
  return null;
}

/** Signs in. The Traveller Name and password go to AGT IAM unchanged (IAM-6). */
export const signInWithAgt = (travellerName: string, password: string, rememberMe: boolean) =>
  apiRequest<MemberSession>('/api/member/iam/login', { method: 'POST', json: { travellerName, password, rememberMe } });

export const getIamStatus = () => apiRequest<IamStatus>('/api/admin/iam');
