/**
 * Dispatch's error codes and field codes, added to the core's and AGT sign-in's (API-6, I18N-6). The core turns them into text:
 * `errorText()` and `fieldErrorText()` in `@agt/core/lib/errors`.
 */
import { AGT_SIGN_IN_ERROR_CODES, AGT_SIGN_IN_FIELD_CODES } from '@agt/agt-sign-in/lib/errors';
import { CORE_ERROR_CODES, CORE_FIELD_CODES, fieldErrorText } from '@agt/core/lib/errors';
import type { ErrorParams, ErrorTranslations, FieldError as CoreFieldError } from '@agt/core/lib/errors';
import { DISCORD_ADMIN_ERROR_CODES } from '@agt/discord/lib/errors';
import { getTranslations } from '../translations';

/** Every `error` code the public pages can get. */
export const ERROR_CODES = [
  ...CORE_ERROR_CODES, 'setup_password_missing',
  ...AGT_SIGN_IN_ERROR_CODES,
  // App-specific.
  'revision_open',
  // Civilizations added by hand (#11).
  'civilization_in_use', 'civilization_from_directory',
] as const;

/** App-specific error codes that only the admin dashboard can get; their strings live in `src/admin/i18n.ts`. */
export const ADMIN_ERROR_CODES = ['file_required', ...DISCORD_ADMIN_ERROR_CODES, 'fetch_unavailable', 'fetch_running'] as const;

/** Every field `code`. */
export const FIELD_CODES = [
  ...CORE_FIELD_CODES,
  // A civilization added by hand that the list has but does not offer (#11).
  'not_offered',
  ...AGT_SIGN_IN_FIELD_CODES,
] as const;

export type FieldCode = (typeof FIELD_CODES)[number];
export type FieldError = CoreFieldError<FieldCode>;

/** A field error with its message in the given translations (English by default, as the server sends it). */
export function fieldError(
  field: string,
  code: FieldCode,
  label: string,
  params?: ErrorParams,
  translations: ErrorTranslations = getTranslations('en'),
): FieldError {
  const error: FieldError = { field, code, message: '' };
  if (params) error.params = params;
  error.message = fieldErrorText(error, label, translations);
  return error;
}
