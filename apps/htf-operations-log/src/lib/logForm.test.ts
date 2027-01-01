import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { baseOf, changedFormFields, formOf, isEditable, isOwnDraft, isProposing, isSameBase, withDraft } from './logForm';
import { emptyLog } from './logInput';
import type { ManagedLogDetails } from './logs';

const log = (changes: Partial<ManagedLogDetails> = {}): ManagedLogDetails => ({
  ...emptyLog('2026-06-20'), title: 'Title', body: ' Text', reportingTraveller: 'Tess', mentionedTravellers: 'A,B', links: ['', 'https://example.org'],
  id: 'l', status: 'published', version: 3, authorId: 'm', authorName: 'Tess', submittedAt: null, publishedAt: null, createdAt: '', updatedAt: '',
  proposalStatus: null, events: [], proposal: null, actions: ['edit'], canAnnounce: false, ...changes,
});
const proposal = { status: 'submitted' as const, version: 2, authorName: 'Tess', content: { ...emptyLog('2026-06-20'), title: 'Better' }, submittedAt: '' };

describe('the form of the write page', () => {
  it('differs only by what the server would keep', () => {
    const form = formOf(log());
    assert.deepEqual(Object.keys(form), Object.keys(emptyLog('')));
    assert.deepEqual(changedFormFields(log(), form), [], 'an imported log is kept as the sheet had it');
    const untidy = { ...form, title: 'Title ', links: ['https://example.org', ''], images: [{ url: '', caption: '', credit: '' }] };
    assert.deepEqual(changedFormFields(log(), untidy), []);
    assert.deepEqual(changedFormFields(log(), { ...untidy, body: 'Other', planetIndex: 0 }), ['body', 'planetIndex']);
  });

  it('goes on with the open proposal of who proposes', () => {
    assert.equal(formOf(log({ actions: ['revise'], proposal })).title, 'Better');
    assert.equal(formOf(log({ actions: [], proposal })).title, 'Title');
  });

  it('takes the reporting traveller of a draft only from a reviewer', () => {
    const draft = { ...formOf(log()), body: 'Mine', reportingTraveller: 'Someone', proposalVersion: 0 };
    assert.deepEqual([withDraft(log(), draft, false).body, withDraft(log(), draft, false).reportingTraveller], ['Mine', 'Tess']);
    assert.deepEqual(withDraft(log(), draft, true), { ...formOf(log()), body: 'Mine', reportingTraveller: 'Someone' });
  });

  it('knows what saves itself, and what somebody else has changed', () => {
    assert.ok(isOwnDraft(null) && isOwnDraft(log({ status: 'draft' })) && !isOwnDraft(log({ status: 'submitted' })));
    assert.ok(isProposing(log({ actions: ['revise'] })) && !isProposing(log({ actions: ['edit', 'revise'] })));
    assert.ok(isEditable(null) && isEditable(log()) && !isEditable(log({ actions: [] })));
    assert.ok(isSameBase(baseOf(log()), { version: 3, proposalVersion: 0 }));
    assert.ok(isSameBase(baseOf(log()), baseOf(log({ proposal }))), 'somebody’s proposal changes nothing for a Manager');
    assert.equal(isSameBase(baseOf(log({ actions: ['revise'] })), baseOf(log({ actions: ['revise'], proposal }))), false);
  });
});
