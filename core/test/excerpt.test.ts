import assert from 'node:assert/strict';
import { it } from 'node:test';
import { excerptOf, markdownToText } from '../lib/excerpt';

it('leaves the words of a Markdown text', () => {
  assert.equal(markdownToText('# Title\n\n> A *quote* with ![image](a.png) and [a link](https://x.y)\n\n- item'), 'Title A quote with and a link item');
  assert.equal(markdownToText('<b>raw</b> | cell |'), 'raw cell');
});

it('cuts an excerpt at a word', () => {
  assert.equal(excerptOf('Short **body**.', 50), 'Short body.');
  assert.equal(excerptOf('one two three four', 15), 'one two three…');
});
