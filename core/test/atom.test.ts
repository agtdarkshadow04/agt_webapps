import assert from 'node:assert/strict';
import { it } from 'node:test';
import { atomFeed, xmlText } from '../server/atom';

const feed = { title: 'News & <more>', generator: 'An app', publicUrl: 'https://app.example.org/news', path: '/api/things.atom' };

it('escapes every XML special character and drops what XML cannot carry', () => {
  assert.equal(xmlText(`<a href="x">&'</a>`), '&lt;a href=&quot;x&quot;&gt;&amp;&apos;&lt;/a&gt;');
  assert.equal(xmlText('tab\tline\nok\u0000\u001f\uffff'), 'tab\tline\nok');
  assert.equal(xmlText('lone \ud800 surrogate, pair 😀'), 'lone  surrogate, pair 😀');
});

it('links every entry with its full address, and was updated when its latest entry was', () => {
  const entry = {
    id: 'a', title: 'One', href: '?thing=a&b', publishedAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-03-01T00:00:00.000Z',
    author: 'Ana', categories: ['X', 'Y'], content: 'Text',
  };
  const xml = atomFeed({ ...feed, entries: [entry, { ...entry, id: 'b', updatedAt: '2026-02-01T00:00:00.000Z', summary: 'Short' }] });
  assert.ok(xml.includes('<title type="text">News &amp; &lt;more&gt;</title>\n  <updated>2026-03-01T00:00:00.000Z</updated>'));
  assert.ok(xml.includes('href="https://app.example.org/news/?thing=a&amp;b"/>'));
  assert.ok(xml.includes('<link rel="self" type="application/atom+xml" href="https://app.example.org/news/api/things.atom"/>'));
  assert.ok(xml.includes('<category term="X"/>\n    <category term="Y"/>\n    <content'), 'no summary unless there is one');
  assert.equal(xml.split('<summary').length, 2);
});

it('is valid without an entry', () => {
  assert.match(atomFeed({ ...feed, entries: [] }), /<updated>\d{4}-\d{2}-\d{2}T[\d:.]+Z<\/updated>/);
});
