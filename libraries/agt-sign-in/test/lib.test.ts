import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CORE_ADMIN_TRANSLATIONS } from '@agt/core/lib/adminTranslations';
import { CORE_TRANSLATIONS, LOCALES } from '@agt/core/lib/translations';
import { AGT_SIGN_IN_ADMIN_TRANSLATIONS } from '../lib/adminTranslations';
import { iamCredentialError } from '../lib/agtSignIn';
import { AGT_SIGN_IN_ERROR_CODES, AGT_SIGN_IN_FIELD_CODES } from '../lib/errors';
import { AGT_SIGN_IN_TRANSLATIONS } from '../lib/translations';

const placeholders = (text: string) => [...text.matchAll(/\{\{\w+\}\}/g)].map((match) => match[0]).sort();

describe('AGT sign-in\'s strings', () => {
  it('exist in every language, with the same placeholders, and replace none of the core\'s', () => {
    for (const [tables, core] of [[AGT_SIGN_IN_TRANSLATIONS, CORE_TRANSLATIONS], [AGT_SIGN_IN_ADMIN_TRANSLATIONS, CORE_ADMIN_TRANSLATIONS]] as unknown as Record<string, Record<string, string>>[][]) {
      for (const { value } of LOCALES) {
        assert.deepEqual(Object.keys(tables[value]).sort(), Object.keys(tables.en).sort(), value);
        for (const [key, english] of Object.entries(tables.en)) {
          assert.ok(!(key in core.en), key);
          assert.ok(tables[value][key].trim(), `${value}: ${key} is empty`);
          assert.deepEqual(placeholders(tables[value][key]), placeholders(english), `${value}: ${key}`);
        }
      }
    }
  });

  it('have a text for every code', () => {
    for (const code of AGT_SIGN_IN_ERROR_CODES) assert.ok(AGT_SIGN_IN_TRANSLATIONS.en[`error.${code}`], code);
    for (const code of AGT_SIGN_IN_FIELD_CODES) assert.ok(AGT_SIGN_IN_TRANSLATIONS.en[`field.${code}`], code);
  });
});

describe('a Traveller Name or password (IAM-6)', () => {
  it('has 1–42 code points without control characters, untrimmed', () => {
    assert.equal(iamCredentialError(' q"uo,te+s\\ok ', 'password'), null);
    assert.equal(iamCredentialError('🚀'.repeat(42), 'travellerName'), null);
    assert.equal(iamCredentialError('🚀'.repeat(43), 'travellerName')?.code, 'too_long');
    assert.equal(iamCredentialError('a\rb', 'travellerName')?.code, 'invalid_format');
    assert.equal(iamCredentialError('', 'password')?.code, 'required');
  });
});
