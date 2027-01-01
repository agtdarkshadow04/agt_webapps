import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ManagedArticle } from './articles';
import { changedFormFields, fieldsOf, formOf, isOwnDraft, withDraft } from './articleForm';

const upload = '5f0c3a1e-2b4d-4c6e-8f10-123456789abc';
const article = (changes: Partial<ManagedArticle> = {}): ManagedArticle => ({
  id: 'a', status: 'published', title: 'Title', summary: '', body: 'Text', releaseDate: '3000-01-01', location: '', category: { id: 'news', name: 'News' },
  civilization: null, author: { id: 'm', name: 'M' }, coverUploadId: upload, coverUrl: '', coverAlt: 'A map', cover: { url: `/uploads/${upload}.png`, alt: 'A map' },
  suggestedLevel: 1, securityLevel: 2, pinned: false, announce: false, submittedAt: null, publishedAt: null, lastEditedAt: null, deletedAt: null,
  createdAt: '', updatedAt: '', version: 3, events: [], revision: null, deletionRequest: null, actions: ['edit'], ...changes,
} as ManagedArticle);
const revision = (status: 'draft' | 'submitted') =>
  ({ id: 'r', status, version: 1, authorName: 'M', content: { title: 'Better', summary: '', body: 'Text', location: '' }, createdAt: '', updatedAt: '' });

describe('the form of the write page', () => {
  it('sends the article as it is when nothing was changed', () => {
    const form = formOf(article());
    assert.deepEqual(changedFormFields(article(), form), []);
    assert.equal(form.coverUpload, `/uploads/${upload}.png`);
    const fields = fieldsOf(form);
    assert.equal(fields.coverUploadId, upload);
    assert.equal(fields.civilizationId, null);
    assert.equal('securityLevel' in fields || 'coverUpload' in fields, false);
  });

  it('finds what differs, except for spaces that are not kept', () => {
    const form = { ...formOf(article()), title: ' Title ', body: 'Text ', securityLevel: 0 };
    assert.deepEqual(changedFormFields(article(), form), ['body', 'securityLevel']);
  });

  it('takes from a draft only what its writer may change', () => {
    const draft = { ...formOf(article()), title: 'Mine', categoryId: 'other', securityLevel: 0 };
    const proposing = article({ actions: ['propose'] });
    const form = withDraft(proposing, draft);
    assert.deepEqual([form.title, form.categoryId, form.securityLevel], ['Mine', 'news', 2]);
    assert.deepEqual(changedFormFields(proposing, form), ['title']);
    assert.equal(withDraft(article(), draft).categoryId, 'other');
  });

  it('knows what saves itself: what nobody else has', () => {
    assert.ok(isOwnDraft(null));
    assert.ok(isOwnDraft(article({ status: 'draft' })));
    assert.ok(isOwnDraft(article({ actions: ['propose'] })));
    assert.ok(isOwnDraft(article({ actions: ['propose', 'submitRevision'], revision: revision('draft') })));
    assert.equal(isOwnDraft(article({ actions: ['propose'], revision: revision('submitted') })), false);
    assert.equal(isOwnDraft(article()), false);
    assert.equal(isOwnDraft(article({ status: 'changes_requested' })), false);
  });
});
