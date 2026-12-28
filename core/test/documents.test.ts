import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { it } from 'node:test';

it('the links between the suite\'s documents lead somewhere', () => {
  const documents = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '*.md'], { cwd: '..', encoding: 'utf8' })
    .split('\0').filter((file) => file && existsSync(path.join('..', file)));
  assert.ok(documents.length > 10);
  for (const file of documents) {
    // Not what is only an example, in code.
    const text = readFileSync(path.join('..', file), 'utf8').replace(/^ *```[^]*?^ *```$/gm, '').replace(/`[^`\n]*`/g, '');
    for (const [, link] of text.matchAll(/\]\((?![a-z]+:|#)([^)#\s]+)/g)) {
      assert.ok(existsSync(path.join('..', path.dirname(file), link)), `${file} links to ${link}, which does not exist`);
    }
  }
});
