import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CORE_TRANSLATIONS, LOCALES, formatTranslation } from '../lib/translations';

const placeholders = (text: string) => [...text.matchAll(/\{\{\w+\}\}/g)].map((match) => match[0]).sort();

describe('the core\'s strings', () => {
  it('exist in every language, with the same placeholders', () => {
    for (const { value } of LOCALES) {
      const table = CORE_TRANSLATIONS[value];
      assert.deepEqual(Object.keys(table).sort(), Object.keys(CORE_TRANSLATIONS.en).sort(), value);
      for (const [key, english] of Object.entries(CORE_TRANSLATIONS.en)) {
        const text = table[key as keyof typeof table];
        assert.ok(text.trim(), `${value}: ${key} is empty`);
        assert.deepEqual(placeholders(text), placeholders(english), `${value}: ${key}`);
      }
    }
  });

  it('take values, and keep a placeholder without one', () => {
    assert.equal(formatTranslation('{{a}} and {{b}}', { a: 1 }), '1 and {{b}}');
  });
});
