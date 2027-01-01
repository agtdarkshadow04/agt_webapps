/**
 * Error codes and their translated text (API-6, I18N-6). The server sends a stable `error` code, one `FieldError` per
 * wrong field, and English `message`s. The browser shows every error in the reader's language through `errorText()` and
 * `fieldErrorText()` only, and falls back to the English `message` only for a code it does not know.
 */
import { CORE_TRANSLATIONS, formatTranslation } from './translations';

/**
 * The `error` codes of the core's own routes; the core has a text for each. Two more, `setup_password_missing` (its text
 * names the app's variable) and `file_required` (the dashboard only), get their text from the app.
 */
export const CORE_ERROR_CODES = [
  'invalid_request', 'validation_failed', 'unknown_setting', 'invalid_setting',
  'unauthorized', 'invalid_credentials', 'invalid_setup_password', 'csrf', 'not_found',
  'defined_in_config', 'conflict', 'setup_complete', 'file_too_large', 'field_too_large', 'multipart_required',
  'archive_rejected', 'rate_limited', 'internal', 'maintenance', 'unexpected_file', 'forbidden',
  'image_rejected', 'image_in_use', 'member_images_closed', 'draft_changed',
] as const;

/** The codes of a wrong field that the core has a text for. */
export const CORE_FIELD_CODES = [
  'required', 'too_long', 'too_short', 'out_of_range', 'too_many', 'invalid_format', 'invalid_url', 'not_allowed',
  'duplicate', 'mismatch', 'same_as_setup_password',
] as const;

export type CoreFieldCode = (typeof CORE_FIELD_CODES)[number];
export type ErrorParams = Record<string, string | number | boolean>;

/** What is wrong with one field, or a notice about it that blocks nothing (API-2, API-6). An app names its own codes. */
export interface FieldError<Code extends string = string> {
  /** The request property; dotted for nested ones (`links.2`). */
  field: string;
  code: Code;
  /** English text (server) or text in the form's language (shared validators in the browser). */
  message: string;
  params?: ErrorParams;
}

/** The body of every error response (API-6). */
export interface ApiErrorBody<Code extends string = string> {
  error: string;
  message: string;
  fields?: FieldError<Code>[];
  /** Values the message needs, e.g. `{ retryAfterSeconds }` for `maintenance`. */
  params?: ErrorParams;
}

/** The strings `errorText()` and `fieldErrorText()` read: `error.<code>` and `field.<code>` keys. */
export type ErrorTranslations = Readonly<Record<string, string>>;

const MEGABYTE = 1024 * 1024;

/** Values for the placeholders: byte counts are shown in MB, every other value as it is. */
function placeholderValues(params: ErrorParams | undefined): Record<string, string | number> {
  const values: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(params ?? {})) {
    values[key] = key === 'maxBytes' && typeof value === 'number'
      ? `${Math.round((value / MEGABYTE) * 10) / 10} MB`
      : typeof value === 'boolean' ? String(value) : value;
  }
  return values;
}

/** The translated text of a field error, with the translated field label as `{{field}}`. */
export function fieldErrorText(error: Pick<FieldError, 'code' | 'message' | 'params'>, label: string, translations: ErrorTranslations): string {
  const template = translations[`field.${error.code}`];
  if (!template) return error.message;
  return formatTranslation(template, { ...placeholderValues(error.params), field: label });
}

/** A field error with the core's English text, as the server sends it. `label` names the field in it. */
export const coreFieldError = (field: string, code: CoreFieldCode, label: string, params?: ErrorParams): FieldError<CoreFieldCode> => ({
  field, code, message: fieldErrorText({ code, message: '', params }, label, CORE_TRANSLATIONS.en), ...(params ? { params } : {}),
});

interface CodedError {
  code: string | null;
  message: string;
  params?: ErrorParams;
}

const isCoded = (value: unknown): value is CodedError =>
  typeof value === 'object' && value !== null && 'code' in value && 'message' in value;

/**
 * The translated text of an error: an API error's code with its params, else the server's English message for an
 * unknown code, else the error's own message.
 */
export function errorText(error: unknown, translations: ErrorTranslations): string {
  if (isCoded(error)) {
    const template = error.code ? translations[`error.${error.code}`] : undefined;
    if (template) return formatTranslation(template, placeholderValues(error.params));
    return error.message;
  }
  if (error instanceof Error) return error.message;
  return String(error);
}
