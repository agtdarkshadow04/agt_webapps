import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { EMPTY_FORM, contentOf, formOf, moveForm } from './eventForm';
import { EVENT_LIMITS, changedEventFields, checkAgtUsername, checkEvent } from './eventInput';
import type { EventContent } from './events';

const EVENT: EventContent = {
  name: 'Rally', type: 'Race', civilization: null, start: '2031-09-10T10:00:00.000Z', end: null, description: '', links: [],
  galaxy: 'Euclid', region: 'Core', system: 'Athena', planet: null, portalCode: '0123456789AB', coverImageId: null,
};
const wrong = (changes: Partial<EventContent>) => checkEvent({ ...EVENT, ...changes }).errors.map(({ field, code }) => `${field} ${code}`);

describe('what an event says', () => {
  it('is stored without the spaces around it, and its text as it was written', () => {
    const { event, errors } = checkEvent({
      ...EVENT, name: ' Rally ', civilization: ' ', planet: ' Nexus ', start: '2031-09-10T10:00Z', end: '2031-09-10T11:00:00Z', description: '  * one\r\n* two\r',
      links: [' https://example.org/a ', '', 'https://example.org/a'], portalCode: ' 0123456789ab ',
    });
    assert.deepEqual(errors, []);
    assert.deepEqual(event, {
      ...EVENT, planet: 'Nexus', end: '2031-09-10T11:00:00.000Z', description: '  * one\n* two\n', links: ['https://example.org/a'],
    });
    assert.equal(checkEvent({ ...EVENT, description: ' \n ' }).event.description, '');
  });

  it('is refused where something is missing, too long or wrong', () => {
    const nothing = { name: '', type: ' ', start: '', galaxy: '', region: '', system: '', portalCode: '' };
    assert.deepEqual(wrong(nothing), Object.keys(nothing).map((field) => `${field} required`));
    for (const field of ['name', 'type', 'civilization', 'galaxy', 'region', 'system', 'planet', 'description'] as const) {
      assert.deepEqual(wrong({ [field]: '🚀'.repeat(EVENT_LIMITS[field]) }), [], field);
      assert.deepEqual(wrong({ [field]: 'x'.repeat(EVENT_LIMITS[field] + 1) }), [`${field} too_long`]);
    }
    for (const start of ['tomorrow', '2031-09-10T10:00', '2031-09-10T10:00:00+02:00', '2031-02-30T10:00:00Z', '2031-09-10T25:00:00Z']) {
      assert.deepEqual(wrong({ start }), ['start invalid_format'], start);
    }
    assert.deepEqual(wrong({ end: '2031-09-10T09:59:00Z' }), ['end end_before_start']);
    assert.deepEqual(wrong({ end: EVENT.start }), []);
    for (const portalCode of ['123', '0123456789ABC', '0123-456789A']) assert.deepEqual(wrong({ portalCode }), ['portalCode invalid_format'], portalCode);
    assert.deepEqual(wrong({ links: ['https://example.org/', 'javascript:alert(1)', 'example.org'] }), ['links.1 invalid_url', 'links.2 invalid_url']);
    assert.deepEqual(wrong({ links: Array.from({ length: 21 }, (_, index) => `https://example.org/${index}`) }), ['links too_many']);
  });

  it('names the fields that a change touches', () => {
    assert.deepEqual(changedEventFields(EVENT, { ...EVENT, links: [], name: 'Race', planet: 'Nexus' }), ['name', 'planet']);
  });
});

it('a visitor gives an AGT username', () => {
  assert.deepEqual(checkAgtUsername(' Ana '), { username: 'Ana', errors: [] });
  assert.equal(checkAgtUsername(' ').errors[0].code, 'required');
  assert.equal(checkAgtUsername('x'.repeat(65)).errors[0].code, 'too_long');
});

it('the form has times at the reader’s UTC offset, and keeps them when that changes', () => {
  const form = formOf(EVENT, 120);
  assert.deepEqual([form.start, form.end], ['2031-09-10T12:00', '']);
  assert.deepEqual(checkEvent(contentOf(form, null, 120)).event, EVENT);
  assert.equal(moveForm(form, 120, -60).start, '2031-09-10T09:00');
  assert.deepEqual(checkEvent(contentOf(EMPTY_FORM, null, 0)).errors.map(({ field }) => field), ['name', 'type', 'start', 'region', 'system', 'portalCode']);
});
