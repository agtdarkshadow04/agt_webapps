import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkApiDocument, checkConfigExample, checkErrorCodes, checkVersions } from '@agt/core/testing/checks';
import { ADMIN_ERROR_CODES, ERROR_CODES, FIELD_CODES } from '../../src/lib/errors';
import { EDITABLE_SETTINGS, parseConfigText } from '../config';
import { createTestServer } from './helpers';

// What the core checks of every app: versions, the API document, error codes and the example configuration.

checkVersions(createTestServer);
// The routes that show a signed-in member more than a visitor (`auth: 'viewer'`).
checkApiDocument(createTestServer, (url) => url.startsWith('/api/articles') || url === '/api/tags');
checkErrorCodes(createTestServer, { errors: [...ERROR_CODES, ...ADMIN_ERROR_CODES], fields: FIELD_CODES });

describe('config.yaml', () => {
  checkConfigExample(parseConfigText, Object.keys(EDITABLE_SETTINGS));

  it('refuses a key it does not know, by its name', () => {
    assert.throws(() => parseConfigText('site:\n  titel: Articles\n'), /site\.titel/);
  });

  it('refuses a security level that does not exist', () => {
    assert.throws(() => parseConfigText('articles:\n  defaultLevel: 6\n'), /articles\.defaultLevel/);
  });
});
