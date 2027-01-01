import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { dailyGrid, dailyScore, dailyShareText, dailyStreak, dayOf, nextDayStart } from './daily';

describe('the Daily Challenge', () => {
  it('has days in UTC', () => {
    assert.equal(dayOf(new Date('2031-03-01T23:59:59.999Z')), '2031-03-01');
    assert.equal(dayOf(new Date('2031-03-02T00:00:00.000Z')), '2031-03-02');
    assert.equal(nextDayStart(new Date('2031-12-31T10:00:00.000Z')).toISOString(), '2032-01-01T00:00:00.000Z');
    assert.equal(nextDayStart(new Date('2031-03-01T00:00:00.000Z')).toISOString(), '2031-03-02T00:00:00.000Z');
  });

  it('counts a streak up to today, or to yesterday while today is open, and the best one', () => {
    assert.deepEqual(dailyStreak([], '2031-03-10'), { current: 0, best: 0 });
    assert.deepEqual(dailyStreak(['2031-03-08', '2031-03-09', '2031-03-10'], '2031-03-10'), { current: 3, best: 3 });
    assert.deepEqual(dailyStreak(['2031-03-08', '2031-03-09'], '2031-03-10'), { current: 2, best: 2 });
    assert.deepEqual(dailyStreak(['2031-03-01', '2031-03-02', '2031-03-03', '2031-03-05'], '2031-03-07'), { current: 0, best: 3 });
    assert.deepEqual(dailyStreak(['2031-03-01', '2031-03-02', '2031-03-03', '2031-03-09', '2031-03-10'], '2031-03-10'), { current: 2, best: 3 });
    assert.deepEqual(dailyStreak(['2032-02-28', '2032-02-29', '2032-03-01'], '2032-03-01'), { current: 3, best: 3 });
  });

  it('is shared as a score and a grid that give nothing away, with the streak of a member', () => {
    const outcomes = ['correct', 'wrong', 'left_out', 'correct'] as const;
    assert.equal(dailyGrid(outcomes), '🟩🟥⬛🟩');
    assert.deepEqual(dailyScore(outcomes), { score: 2, total: 3 });
    const t = { productName: 'Trivia', dailyShareText: '{{product}} {{day}}: {{score}}/{{total}} {{grid}}', dailyShareStreak: 'Streak: {{count}}' };
    assert.equal(dailyShareText({ t, day: '2031-03-10', outcomes, streak: 0 }), 'Trivia 2031-03-10: 2/3 🟩🟥⬛🟩');
    assert.equal(dailyShareText({ t, day: '2031-03-10', outcomes, streak: 4 }), 'Trivia 2031-03-10: 2/3 🟩🟥⬛🟩 Streak: 4');
  });
});
