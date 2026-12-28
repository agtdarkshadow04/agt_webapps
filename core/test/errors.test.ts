import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { CORE_ERROR_CODES, CORE_FIELD_CODES } from '../lib/errors';
import { CORE_TRANSLATIONS } from '../lib/translations';

describe('error codes', () => {
  it('each have a text, and field texts name the field', () => {
    const texts: Record<string, string> = CORE_TRANSLATIONS.en;
    for (const code of CORE_ERROR_CODES) assert.ok(texts[`error.${code}`], code);
    for (const code of CORE_FIELD_CODES) {
      assert.ok(texts[`field.${code}`], code);
      if (code !== 'same_as_setup_password') assert.ok(texts[`field.${code}`].includes('{{field}}'), code);
    }
  });

  it('include every code the core sends, but the two whose text the app has', () => {
    const known = new Set<string>([...CORE_ERROR_CODES, 'setup_password_missing', 'file_required']);
    const sources = readdirSync('server', { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.ts'))
      .map((name) => readFileSync(path.join('server', name), 'utf8')).join('\n');
    const sent = [...sources.matchAll(/new HttpError\(\s*\d+,\s*'([a-z_]+)'/g)].map((match) => match[1]);
    assert.ok(sent.length > 15, 'the codes were read');
    for (const code of sent) assert.ok(known.has(code), `${code} is missing from CORE_ERROR_CODES`);
  });
});
