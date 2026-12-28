import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ADMIN_TRANSLATIONS } from '../admin/i18n';
import { TRANSLATIONS } from '../translations';
import { checkErrorTexts } from '@agt/core/testing/translations';
import { errorText, fieldErrorText } from '@agt/core/lib/errors';
import { ADMIN_ERROR_CODES, ERROR_CODES, FIELD_CODES, fieldError } from './errors';

// Translated errors (AGT web app spec I18N-6, TEST-4).

describe('translated errors (I18N-6)', () => {
  checkErrorTexts({ errors: ERROR_CODES, adminErrors: ADMIN_ERROR_CODES, fields: FIELD_CODES }, TRANSLATIONS.en, ADMIN_TRANSLATIONS.en);

  it('translates error codes with their params, and falls back to the message for unknown codes', () => {
    const t = TRANSLATIONS.de as Record<string, string>;
    assert.equal(errorText({ code: 'rate_limited', message: 'Too many', params: { retryAfterSeconds: 42 } }, t),
      'Zu viele Anfragen. Versuchen Sie es in 42 Sekunden erneut.');
    assert.equal(errorText({ code: 'file_too_large', message: 'x', params: { maxBytes: 10 * 1024 * 1024 } }, t),
      'Die Datei ist zu groß. Die Grenze liegt bei 10 MB.');
    assert.equal(errorText({ code: 'something_new', message: 'English from a newer server.' }, t), 'English from a newer server.');
    assert.equal(errorText({ code: null, message: 'HTTP 502' }, t), 'HTTP 502');
    assert.equal(errorText(new TypeError('Failed to fetch'), t), 'Failed to fetch');
    // Admin-only codes come from the admin strings.
    assert.equal(errorText({ code: 'file_required', message: 'x' }, { ...t, ...ADMIN_TRANSLATIONS.de }), 'Wählen Sie eine Datei zum Hochladen.');
  });

  it('translates field errors with the translated label, whoever found them', () => {
    const t = TRANSLATIONS.fr as Record<string, string>;
    const server = { field: 'name', code: 'too_long' as const, message: 'The name must be at most 100 characters.', params: { max: 100 } };
    assert.equal(fieldErrorText(server, 'Nom', t), 'Nom doit comporter au plus 100 caractères.');
    assert.equal(fieldErrorText({ ...server, code: 'not_a_code' as never }, 'Nom', t), server.message, 'unknown code: the message');

    // English messages by default, as the server sends them.
    assert.deepEqual(fieldError('username', 'required', 'The admin username'),
      { field: 'username', code: 'required', message: 'The admin username is required.' });
  });
});
