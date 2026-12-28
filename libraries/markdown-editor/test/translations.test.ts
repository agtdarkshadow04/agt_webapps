import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CORE_TRANSLATIONS, LOCALES } from '@agt/core/lib/translations';
import { MARKDOWN_EDITOR_TRANSLATIONS } from '../lib/translations';

const placeholders = (text: string) => [...text.matchAll(/\{\{\w+\}\}/g)].map((match) => match[0]).sort();

describe('the editor\'s strings', () => {
  it('exist in every language, with the same placeholders, and replace none of the core\'s', () => {
    const tables = MARKDOWN_EDITOR_TRANSLATIONS as Record<string, Record<string, string>>;
    for (const { value } of LOCALES) {
      assert.deepEqual(Object.keys(tables[value]).sort(), Object.keys(tables.en).sort(), value);
      for (const [key, english] of Object.entries(tables.en)) {
        assert.ok(!(key in CORE_TRANSLATIONS.en), key);
        assert.ok(tables[value][key].trim(), `${value}: ${key} is empty`);
        assert.deepEqual(placeholders(tables[value][key]), placeholders(english), `${value}: ${key}`);
      }
    }
  });
});
