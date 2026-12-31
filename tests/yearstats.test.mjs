// Unit tests for year-to-date effort stats. Run: node tests/yearstats.test.mjs
import { strict as assert } from 'node:assert';
import {
  allPRIds, weekStart, weeksElapsed, sameDayYearBefore, yearStats, yearsWithData,
} from '../app/js/yearstats.js';

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('  ✓', name); };

const EX = [
  { id: 1, type: 'weight_reps' },
  { id: 2, type: 'distance_time' },
  { id: 3, type: 'intensity_time' },
  { id: 4, type: 'level_reps', levelKind: 'set' },
];
let nextId = 1;
const s = (exerciseId, date, f = {}) => ({ id: nextId++, seq: nextId, exerciseId, date, ...f });

test('weekStart is the Monday on or before the date', () => {
  assert.equal(weekStart('2026-12-31'), '2026-12-28'); // Thursday
  assert.equal(weekStart('2026-12-28'), '2026-12-28'); // Monday itself
  assert.equal(weekStart('2027-01-03'), '2026-12-28'); // Sunday, across the year
  assert.equal(weekStart('2026-01-01'), '2025-12-29');
});

test('weeksElapsed counts the partial first week', () => {
  assert.equal(weeksElapsed(2026, '2026-01-01'), 1);
  assert.equal(weeksElapsed(2026, '2026-01-05'), 2); // first Monday starts week 2
  assert.equal(weeksElapsed(2026, '2026-12-31'), 53);
  assert.equal(weeksElapsed(2024, '2024-12-31'), 53); // Jan 1 2024 was a Monday
  assert.equal(weeksElapsed(2024, '2024-12-29'), 52);
});

test('sameDayYearBefore keeps the month-day, Feb 29 included', () => {
  assert.equal(sameDayYearBefore('2027-01-02'), '2026-01-02');
  assert.equal(sameDayYearBefore('2028-02-29'), '2027-02-29');
  assert.ok('2027-02-28' <= sameDayYearBefore('2028-02-29'));
  assert.ok(!('2027-03-01' <= sameDayYearBefore('2028-02-29')));
});

test('workouts are distinct days; sets, volume and reps add up', () => {
  const sets = [
    s(1, '2026-03-02', { weight: 100, reps: 5 }),
    s(1, '2026-03-02', { weight: 100, reps: 5 }),
    s(4, '2026-03-02', { level: 1, reps: 20 }),
    s(1, '2026-03-04', { weight: 50, reps: 10 }),
  ];
  const y = yearStats({ sets, exercises: EX, year: 2026 });
  assert.equal(y.workouts, 2);
  assert.equal(y.sets, 4);
  assert.equal(y.volumeKg, 100 * 5 * 2 + 500);
  assert.equal(y.reps, 5 + 5 + 20 + 10);
  assert.equal(y.months[2], 2);
  assert.equal(y.months.reduce((a, b) => a + b), 2);
});

test('only dates in the year and up to `through` count', () => {
  const sets = [
    s(1, '2025-12-31', { weight: 1, reps: 1 }),
    s(1, '2026-01-01', { weight: 1, reps: 1 }),
    s(1, '2026-06-01', { weight: 1, reps: 1 }),
    s(1, '2027-01-01', { weight: 1, reps: 1 }),
  ];
  assert.equal(yearStats({ sets, exercises: EX, year: 2026 }).workouts, 2);
  assert.equal(yearStats({ sets, exercises: EX, year: 2026, through: '2026-05-31' }).workouts, 1);
});

test('cardio time, distance and intensity minutes', () => {
  const sets = [
    s(2, '2026-02-01', { distance: 5000, time: 1500 }),
    s(3, '2026-02-02', { intensity: 1, time: 600 }),
    s(3, '2026-02-02', { intensity: 3, time: 900 }),
    s(3, '2026-02-02', { intensity: 2, time: 300 }),
  ];
  const y = yearStats({ sets, exercises: EX, year: 2026 });
  assert.equal(y.timedSec, 1500 + 600 + 900 + 300);
  assert.equal(y.distanceM, 5000);
  assert.deepEqual(y.intensitySec, [0, 600, 300, 900]);
  assert.equal(y.volumeKg, 0);
});

test('PRs come from full history but count only inside the year', () => {
  const sets = [
    s(1, '2025-05-01', { weight: 100, reps: 5 }), // first set at 5 reps: a PR too
    s(1, '2025-06-01', { weight: 105, reps: 5 }), // PR in 2025
    s(1, '2026-01-10', { weight: 100, reps: 5 }), // not a PR: 105 stands
    s(1, '2026-02-10', { weight: 110, reps: 5 }), // PR in 2026
    s(3, '2026-02-11', { intensity: 2, time: 600 }),
    s(3, '2026-02-12', { intensity: 2, time: 900 }), // intensity PR
  ];
  const prIds = allPRIds(sets, EX);
  assert.equal(yearStats({ sets, exercises: EX, prIds, year: 2026 }).prs, 2);
  assert.equal(yearStats({ sets, exercises: EX, prIds, year: 2025 }).prs, 2);
});

test('PRs follow date order even when sets arrive unsorted', () => {
  const late = s(1, '2026-02-10', { weight: 110, reps: 5 });
  const early = s(1, '2026-01-10', { weight: 120, reps: 5 });
  assert.deepEqual([...allPRIds([late, early], EX)], [early.id]);
});

test('weeks trained, longest and current streaks', () => {
  const sets = [
    s(1, '2026-01-05'), s(1, '2026-01-07'),      // week of Jan 5 (twice)
    s(1, '2026-01-12'), s(1, '2026-01-19'),      // 3 weeks in a row
    s(1, '2026-02-02'),                           // gap, then
    s(1, '2026-12-21'), s(1, '2026-12-29'),       // last two weeks of the year
  ];
  const y = yearStats({ sets, exercises: EX, year: 2026, through: '2026-12-31' });
  assert.equal(y.weeksTrained, 6);
  assert.equal(y.longestStreak, 3);
  assert.equal(y.currentStreak, 2);
  // a week not over yet doesn't break the streak; a missed full week does
  const early = yearStats({ sets, exercises: EX, year: 2026, through: '2026-01-25' });
  assert.equal(early.currentStreak, 3);
  assert.equal(yearStats({ sets, exercises: EX, year: 2026, through: '2026-02-01' }).currentStreak, 3);
  assert.equal(yearStats({ sets, exercises: EX, year: 2026, through: '2026-02-20' }).currentStreak, 0);
});

test('top exercises rank by workout days, then sets', () => {
  const sets = [
    s(1, '2026-01-01'), s(1, '2026-01-01'), s(1, '2026-01-01'),
    s(2, '2026-01-01'), s(2, '2026-01-02'),
    s(3, '2026-01-03'), s(3, '2026-01-04'), s(3, '2026-01-04'),
  ];
  const top = yearStats({ sets, exercises: EX, year: 2026 }).top;
  assert.deepEqual(top.map(t => t.exerciseId), [3, 2, 1]);
  assert.deepEqual(top[0], { exerciseId: 3, days: 2, sets: 3 });
});

test('sets of deleted exercises are ignored', () => {
  const y = yearStats({ sets: [s(99, '2026-01-01')], exercises: EX, year: 2026 });
  assert.equal(y.sets, 0);
  assert.equal(y.workouts, 0);
});

test('yearsWithData lists years newest first and always has this year', () => {
  assert.deepEqual(yearsWithData([s(1, '2024-01-01'), s(1, '2026-01-01')], 2027), [2027, 2026, 2024]);
  assert.deepEqual(yearsWithData([], 2027), [2027]);
});

console.log(`\nyearstats: ${passed} passed`);
