import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { GRACE_MS, answerPoints, drawSpread, isLate, questionLimitMs, rowBonuses, runEndsAt } from './ranked';

describe('ranked points', () => {
  it('are 100 for a right answer, and up to 50 more that fall to 0 at the limit', () => {
    assert.deepEqual([0, 10_000, 20_000, 21_500].map((ms) => answerPoints(true, ms, 20_000)), [150, 125, 100, 100]);
    // Half of a longer limit earns the same.
    assert.equal(answerPoints(true, 20_000, questionLimitMs('ordering', 20)), 125);
  });

  it('are none for a wrong or late answer', () => {
    assert.equal(answerPoints(false, 1000, 20_000), 0);
    assert.deepEqual([isLate(20_000 + GRACE_MS, 20_000), isLate(20_001 + GRACE_MS, 20_000)], [false, true]);
    assert.equal(answerPoints(true, 20_001 + GRACE_MS, 20_000), 0);
  });

  it('grow by 10 for each right answer in a row, up to 50', () => {
    assert.deepEqual(rowBonuses([true, true, true, false, true, true]), [0, 10, 20, 0, 0, 10]);
    assert.deepEqual(rowBonuses(Array<boolean>(8).fill(true)), [0, 10, 20, 30, 40, 50, 50, 50]);
    assert.deepEqual(rowBonuses([true, null, true]), [0, 0, 10], 'a question that was left out changes nothing');
  });
});

describe('ranked time', () => {
  it('is longer for an answer that is typed or arranged', () => {
    const limits = (['choice', 'true_false', 'numeric', 'short_answer', 'fill_blank', 'ordering', 'matching'] as const).map((type) => questionLimitMs(type, 20));
    assert.deepEqual(limits, [20_000, 20_000, 30_000, 40_000, 40_000, 40_000, 40_000]);
  });

  it('of a run ends after the limit of each question that is left', () => {
    const startedAt = '2031-01-01T00:00:00.000Z';
    const servedAt = '2031-01-01T00:05:00.000Z';
    assert.equal(runEndsAt(startedAt, null, [20_000, 30_000]), Date.parse(startedAt) + 50_000 + 2 * GRACE_MS);
    assert.equal(runEndsAt(startedAt, { servedAt, limitMs: 40_000 }, [30_000]), Date.parse(servedAt) + 70_000 + 2 * GRACE_MS);
  });
});

describe('the draw of a run', () => {
  const pool = [['big', 20], ['small', 3], ['tiny', 3]].flatMap(([categoryId, count]) =>
    Array.from({ length: Number(count) }, (_, index) => ({ id: `${categoryId}-${index}`, categoryId: String(categoryId) })));
  const inEach = (run: typeof pool) => ['big', 'small', 'tiny'].map((id) => run.filter(({ categoryId }) => categoryId === id).length);

  it('takes from each category in turn, and no question twice', () => {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const run = drawSpread(pool, 9);
      assert.equal(new Set(run.map(({ id }) => id)).size, 9);
      assert.deepEqual(inEach(run), [3, 3, 3]);
    }
    assert.deepEqual(inEach(drawSpread(pool, 12)), [6, 3, 3]);
  });

  it('takes what there is', () => {
    assert.equal(drawSpread(pool.slice(0, 4), 10).length, 4);
    assert.deepEqual(drawSpread([], 10), []);
  });
});
