/** Every error code the app can send: the core's, the libraries' and its own. Each has a text in every language. */
import { AGT_SIGN_IN_ERROR_CODES, AGT_SIGN_IN_FIELD_CODES } from '@agt/agt-sign-in/lib/errors';
import { CORE_ERROR_CODES, CORE_FIELD_CODES } from '@agt/core/lib/errors';
import { DISCORD_ADMIN_ERROR_CODES } from '@agt/discord/lib/errors';

export const ERROR_CODES = [...CORE_ERROR_CODES, 'setup_password_missing', 'revision_open', ...AGT_SIGN_IN_ERROR_CODES] as const;

/** Codes that only the dashboard gets; their texts are in `src/admin/i18n.ts`. */
export const ADMIN_ERROR_CODES = ['file_required', ...DISCORD_ADMIN_ERROR_CODES] as const;

export const FIELD_CODES = [
  ...CORE_FIELD_CODES, ...AGT_SIGN_IN_FIELD_CODES,
  'starts_with_equals', 'end_before_start', 'unchanged', 'word_count', 'duplicate_title', 'duplicate_date_system',
] as const;
