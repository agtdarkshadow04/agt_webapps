import assert from 'node:assert/strict';
import { it } from 'node:test';
import { checkTranslations } from '@agt/core/testing/translations';
import { formatTranslation, getTranslations, TRANSLATIONS } from '../translations';

checkTranslations('interface translations', TRANSLATIONS);

it('the strings fall back to English and take in dynamic values', () => {
  assert.equal(getTranslations('unsupported'), TRANSLATIONS.en);
  assert.equal(
    formatTranslation(TRANSLATIONS.fr['error.rate_limited'], { retryAfterSeconds: 30 }),
    'Trop de requêtes. Réessayez dans 30 secondes.',
  );
});
