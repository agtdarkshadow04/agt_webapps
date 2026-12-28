import assert from 'node:assert/strict';
import { it } from 'node:test';
import { checkTranslations } from '@agt/core/testing/translations';
import { ADMIN_TRANSLATIONS, getAdminTranslations } from '../admin/i18n';

checkTranslations('admin dashboard translations', ADMIN_TRANSLATIONS);

it('the admin strings fall back to English', () => {
  assert.equal(getAdminTranslations('xx'), ADMIN_TRANSLATIONS.en);
});
