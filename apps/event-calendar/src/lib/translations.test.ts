import { checkErrorTexts, checkTranslations } from '@agt/core/testing/translations';
import { ADMIN_TRANSLATIONS } from '../admin/i18n';
import { TRANSLATIONS } from '../translations';
import { ADMIN_ERROR_CODES, ERROR_CODES, FIELD_CODES } from './errors';

// Every string and every error text exists in every language.
checkTranslations('the public pages\' strings', TRANSLATIONS);
checkTranslations('the dashboard\'s strings', ADMIN_TRANSLATIONS);
checkErrorTexts({ errors: ERROR_CODES, adminErrors: ADMIN_ERROR_CODES, fields: FIELD_CODES }, TRANSLATIONS.en, ADMIN_TRANSLATIONS.en);
