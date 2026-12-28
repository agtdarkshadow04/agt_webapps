import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CORE_ADMIN_TRANSLATIONS } from '../lib/adminTranslations';
import { CORE_TRANSLATIONS, LOCALES, formatTranslation } from '../lib/translations';

const placeholders = (text: string) => [...text.matchAll(/\{\{\w+\}\}/g)].map((match) => match[0]).sort();

describe('the core\'s strings', () => {
  it('exist in every language, with the same placeholders', () => {
    for (const tables of [CORE_TRANSLATIONS, CORE_ADMIN_TRANSLATIONS] as Record<string, Record<string, string>>[]) {
      for (const { value } of LOCALES) {
        const table = tables[value];
        assert.deepEqual(Object.keys(table).sort(), Object.keys(tables.en).sort(), value);
        for (const [key, english] of Object.entries(tables.en)) {
          assert.ok(table[key].trim(), `${value}: ${key} is empty`);
          assert.deepEqual(placeholders(table[key]), placeholders(english), `${value}: ${key}`);
        }
      }
    }
  });

  it('take values, and keep a placeholder without one', () => {
    assert.equal(formatTranslation('{{a}} and {{b}}', { a: 1 }), '1 and {{b}}');
  });
});
