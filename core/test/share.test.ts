import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SHARE_TARGETS, shareUrl, siteBase } from '../lib/share';

const id = '5f0c3a1e-2b4d-4c6e-8f10-123456789abc';

describe('share links', () => {
  it('start at site.publicUrl, or at the page\'s origin without it', () => {
    assert.equal(siteBase('https://example.org/news/', 'http://localhost'), 'https://example.org/news');
    assert.equal(siteBase(null, 'http://localhost:8084'), 'http://localhost:8084');
  });

  it('fills in the title and address, encoded, on each https share form', () => {
    const url = `https://news.example.org/?article=${id}`;
    const title = 'Peace & trade: "Gek" talks #1';
    for (const target of SHARE_TARGETS) {
      const link = new URL(shareUrl(target, title, url));
      assert.equal(link.protocol, 'https:');
      const values = [...link.searchParams.values()].join(' ');
      assert.ok(values.includes(url), target);
      if (target !== 'facebook') assert.ok(values.includes(title), target);
    }
    assert.equal(new URL(shareUrl('x', title, url)).hostname, 'x.com');
    assert.equal(new URL(shareUrl('reddit', title, url)).searchParams.get('title'), title);
    assert.equal(new URL(shareUrl('facebook', title, url)).searchParams.get('u'), url);
    assert.equal(new URL(shareUrl('bluesky', title, url)).searchParams.get('text'), `${title} ${url}`);
  });
});
