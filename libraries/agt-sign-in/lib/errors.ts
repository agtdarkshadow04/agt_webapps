/** The codes AGT sign-in adds to the core's (API-6); `translations.ts` has their texts. An app lists them with its own. */
export const AGT_SIGN_IN_ERROR_CODES = [
  'managed_by_iam', 'iam_disabled', 'iam_unavailable', 'iam_bad_gateway', 'iam_timeout', 'app_access_denied',
] as const;

/** The codes of a wrong field (IAM-5). */
export const AGT_SIGN_IN_FIELD_CODES = ['email_not_allowed'] as const;
