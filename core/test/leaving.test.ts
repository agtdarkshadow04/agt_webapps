import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { holdPage, isHeld, leavePage } from '../lib/leaving';

describe('leaving a page', () => {
  it('goes on at once when the page has nothing to lose', () => {
    let left = 0;
    leavePage(() => { left += 1; });
    assert.equal(left, 1);
  });

  it('waits for the page that holds the reader, which lets them go later', () => {
    let left = 0;
    let goOn: (() => void) | null = null;
    const release = holdPage((leave) => { goOn = leave; return true; });
    leavePage(() => { left += 1; });
    assert.equal(left, 0);
    goOn!();
    assert.equal(left, 1);
    release();
    assert.equal(isHeld(() => undefined), false);
  });

  it('asks the page shown now: one that closes late does not release it', () => {
    const release = holdPage(() => false);
    const releaseNext = holdPage(() => true);
    release();
    assert.equal(isHeld(() => undefined), true);
    releaseNext();
  });

  it('asks every part of the page that may have something to lose', () => {
    const releases = [holdPage(() => true), holdPage(() => false)];
    assert.equal(isHeld(() => undefined), true);
    for (const release of releases) release();
    assert.equal(isHeld(() => undefined), false);
  });
});
