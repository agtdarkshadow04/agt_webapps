import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CORE_ADMIN_TRANSLATIONS } from '@agt/core/lib/adminTranslations';
import { LOCALES } from '@agt/core/lib/translations';
import { DISCORD_ADMIN_TRANSLATIONS } from '../lib/adminTranslations';
import { discordReason } from '../lib/discord';
import { DISCORD_ADMIN_ERROR_CODES } from '../lib/errors';

const placeholders = (text: string) => [...text.matchAll(/\{\{\w+\}\}/g)].map((match) => match[0]).sort();

describe('Discord\'s strings', () => {
  it('exist in every language, with the same placeholders, and replace none of the core\'s', () => {
    const tables = DISCORD_ADMIN_TRANSLATIONS as unknown as Record<string, Record<string, string>>;
    for (const { value } of LOCALES) {
      assert.deepEqual(Object.keys(tables[value]).sort(), Object.keys(tables.en).sort(), value);
      for (const [key, english] of Object.entries(tables.en)) {
        assert.ok(!(key in CORE_ADMIN_TRANSLATIONS.en), key);
        assert.ok(tables[value][key].trim(), `${value}: ${key} is empty`);
        assert.deepEqual(placeholders(tables[value][key]), placeholders(english), `${value}: ${key}`);
      }
    }
  });

  it('have a text for every code', () => {
    for (const code of DISCORD_ADMIN_ERROR_CODES) assert.ok(DISCORD_ADMIN_TRANSLATIONS.en[`error.${code}`], code);
  });
});

describe('discordReason', () => {
  it('keeps the HTTP status and names every other code', () => {
    assert.deepEqual(discordReason('http_404'), { key: 'http', status: '404' });
    for (const code of ['timeout', 'network', 'rate_limited', 'restored', 'unavailable'] as const) assert.deepEqual(discordReason(code), { key: code });
    assert.deepEqual(discordReason('http_abc'), { key: 'other' });
    assert.deepEqual(discordReason(''), { key: 'other' });
  });
});
