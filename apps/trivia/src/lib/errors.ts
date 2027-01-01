/** Every error code the app can send: the core's, the libraries' and its own. Each has a text in every language. */
import { AGT_SIGN_IN_ERROR_CODES, AGT_SIGN_IN_FIELD_CODES } from '@agt/agt-sign-in/lib/errors';
import { CORE_ERROR_CODES, CORE_FIELD_CODES } from '@agt/core/lib/errors';
import type { FieldError as AnyFieldError } from '@agt/core/lib/errors';

export const ERROR_CODES = [...CORE_ERROR_CODES, 'setup_password_missing', 'attempt_invalid', 'daily_closed', 'daily_day_over', 'daily_answered', 'nothing_to_save',
  'ranked_closed', 'ranked_too_few', 'ranked_cooldown', 'question_not_current', 'report_exists', 'category_not_empty', ...AGT_SIGN_IN_ERROR_CODES] as const;

/** Codes that only the dashboard gets; their texts are in `src/admin/i18n.ts`. */
export const ADMIN_ERROR_CODES = ['file_required', 'season_started'] as const;

export const FIELD_CODES = [...CORE_FIELD_CODES, ...AGT_SIGN_IN_FIELD_CODES, 'too_few', 'correct_choice_required', 'too_many_words', 'recommended',
  'not_after_start', 'in_the_past', 'season_overlap', 'locked'] as const;
export type FieldError = AnyFieldError<(typeof FIELD_CODES)[number]>;
