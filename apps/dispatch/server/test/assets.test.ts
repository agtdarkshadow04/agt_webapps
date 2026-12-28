import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

// The files themselves and the shared look are the core's (core/test/look.test.ts).

describe('brand assets', () => {
  it('credits every bundled font in the README (DOC-1)', () => {
    const readme = readFileSync('README.md', 'utf8');
    const credits = readme.slice(readme.indexOf('\n## Credits'));
    assert.ok(readme.indexOf('\n## Credits') > readme.indexOf('\n## Troubleshooting'), 'Credits follows Troubleshooting');
    for (const text of ['NMS Futura', 'NMSCD', 'Blend3rman', 'NMS Glyphs Mono', 'Stephan van der Feest', 'Hello Games',
      'Twemoji Country Flags', 'SIL Open Font License 1.1', 'CC BY-NC-SA 4.0', 'CC BY 4.0', 'non-commercially']) {
      assert.ok(credits.includes(text), `Credits mentions ${text}`);
    }
  });
});
