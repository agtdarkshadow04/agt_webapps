/** Tests of an app's strings, each called once from a test file of the app (§17). */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { LOCALES } from '../lib/translations';
import type { Locale } from '../lib/translations';

type Table = Readonly<Record<string, string>>;

const placeholders = (template: string) => (template.match(/\{\{\w+\}\}/g) ?? []).sort();

/** Every language has every string, with the placeholders of the English one (I18N-2, I18N-3). `name` names the table. */
export function checkTranslations(name: string, tables: Record<Locale, Table>): void {
  describe(name, () => {
    it('provides every string for every supported locale, with the same placeholders', () => {
      const english: Table = tables.en;
      const keys = Object.keys(english).sort();
      for (const { value } of LOCALES) {
        assert.deepEqual(Object.keys(tables[value]).sort(), keys, value);
        for (const [key, text] of Object.entries(tables[value])) {
          assert.ok(text.trim(), `${value}.${key} is empty`);
          assert.deepEqual(placeholders(text), placeholders(english[key]), `${value}.${key} placeholders`);
        }
      }
    });
  });
}

/**
 * Every code the browser can get has a text (I18N-6): in the public strings, or in the dashboard's for the codes only
 * the Admin gets. The text of a field names the field, but the one that only makes sense on its own.
 */
export function checkErrorTexts(codes: { errors: readonly string[]; adminErrors: readonly string[]; fields: readonly string[] }, strings: Table, adminStrings: Table): void {
  it('has a text for every error and field code (I18N-6)', () => {
    for (const code of codes.errors) assert.ok(strings[`error.${code}`], code);
    for (const code of codes.adminErrors) assert.ok(adminStrings[`error.${code}`], code);
    for (const code of codes.fields) {
      assert.ok(strings[`field.${code}`], code);
      if (code !== 'same_as_setup_password') assert.ok(strings[`field.${code}`].includes('{{field}}'), code);
    }
  });
}
