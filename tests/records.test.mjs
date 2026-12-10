// Unit tests for PR/trophy detection and the Records tab tables.
// Run: node tests/records.test.mjs
import { strict as assert } from 'node:assert';
import { KG_PER_LB, convertToLevel } from '../app/js/importer.js';
import {
  computePRIds, repRecords, setCountRecords, splitWorkouts, workoutScores, dayScore, scoreBar, riegelTime, epley1RM,
} from '../app/js/records.js';

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('  ✓', name); };

let nextId = 0;
const set = (date, weightKg, reps, extra = {}) =>
  ({ id: ++nextId, date, weight: weightKg, reps, distance: 0, time: 0, level: 0, seq: nextId, ...extra });

test('weight_reps PRs: heavier at same-or-more reps, or a new rep count', () => {
  const sets = [
    set('2024-01-01', 40, 10), // first set ever: new rep count
    set('2024-01-08', 45, 10), // beats 40x10
    set('2024-01-15', 50, 8),  // first 8-rep set (also beats 45 for >=8 reps)
    set('2024-01-22', 48, 8),  // below the 50x8 record
    set('2024-01-29', 30, 10), // 10 reps done before, lighter: not a PR
  ];
  const prs = computePRIds(sets, 'weight_reps');
  assert.deepEqual([...prs].sort((a, b) => a - b), [sets[0].id, sets[1].id, sets[2].id]);
});

// User report: Chest Supported Dumbbell Row 20 lbs × 10, 10, then 20 lbs × 12
// two years later got no trophy — no earlier set had 12+ reps, so there was
// no weight to beat. More reps at the same weight is a rep PR, and so is the
// first set ever at a rep count (including the exercise's very first set).
test('weight_reps PRs: more reps at the same weight, first time at a rep count', () => {
  const lb = 0.45359237;
  const sets = [
    set('2024-12-18', 20 * lb, 10), // first set: PR
    set('2024-12-18', 20 * lb, 10), // repeat: not a PR
    set('2026-11-21', 20 * lb, 12), // first 12-rep set, and more reps at 20 lbs
    set('2026-11-22', 20 * lb, 11), // first 11-rep set, but 20 × 12 already beats it: not a PR
    set('2026-11-23', 20 * lb, 11), // repeat: not a PR
    set('2026-11-24', 25 * lb, 12), // heavier for 12: PR
    set('2026-11-25', 25 * lb, 13), // first 13: PR (and more reps at 25 lbs)
    set('2026-11-26', 15 * lb, 12), // lighter for 12, first time at 15 lbs: not a PR
  ];
  assert.deepEqual([...computePRIds(sets, 'weight_reps')],
    [sets[0].id, sets[2].id, sets[5].id, sets[6].id]);
});

// User report: Vertical Lunge (Right) 70 lbs × 2 got a trophy as the first
// 2-rep set, even though 90 lbs × 4 and 70 lbs × 8 were done earlier.
test('a first-time rep count is not a PR when heavier sets at more reps exist', () => {
  const lb = 0.45359237;
  const sets = [
    set('2026-08-12', 70 * lb, 6),
    set('2026-08-30', 90 * lb, 4),
    set('2026-08-30', 90 * lb, 5),
    set('2026-09-08', 70 * lb, 8),
    set('2026-10-28', 70 * lb, 3),
    set('2026-10-28', 70 * lb, 2),
  ];
  const prs = computePRIds(sets, 'weight_reps');
  assert.ok(!prs.has(sets[4].id), '70 × 3 is not a PR');
  assert.ok(!prs.has(sets[5].id), '70 × 2 is not a PR');
  assert.equal(repRecords(sets).get(2).weight, 90 * lb);
});

// User report: Deadlift 195 × 10, 215 × 6 and 205 × 7 got trophies as the
// most reps ever at those weights, though 205 × 10, 235 × 6 and 225 × 7 were
// already on the Records tab. More reps at a weight is no PR when a heavier
// set already went as many reps.
test('more reps at a weight is not a PR when a heavier set did as many', () => {
  const lb = 0.45359237;
  const sets = [
    set('2026-02-01', 235 * lb, 6),
    set('2026-03-02', 225 * lb, 7),
    set('2026-04-20', 205 * lb, 10),
    set('2026-11-07', 205 * lb, 4),
    set('2026-11-07', 205 * lb, 7),
    set('2026-11-19', 215 * lb, 6),
    set('2026-11-19', 235 * lb, 3),
    set('2026-12-06', 195 * lb, 5),
    set('2026-12-06', 195 * lb, 10),
    set('2026-12-09', 185 * lb, 6),
  ];
  const prs = computePRIds(sets, 'weight_reps');
  assert.deepEqual([...prs], [sets[0].id, sets[1].id, sets[2].id]);
});

// User report: Shrugs history showed trophies on PR days, but Records listed
// only a single rep record — every heavier-day set was at 13+ reps, and the
// table used to drop anything above 12 reps.
test('rep records include high-rep sets (no 12-rep cap)', () => {
  const sets = [
    set('2024-11-20', 40, 15),
    set('2024-11-27', 42.5, 15), // 15-rep PR (has a trophy in history)
    set('2024-12-04', 45, 20),   // first 20-rep set
    set('2024-12-11', 47.5, 15), // 15-rep PR again
    set('2024-12-18', 45, 10),   // the only <=12-rep set ever
  ];
  const recs = repRecords(sets);
  assert.deepEqual([...recs.keys()].sort((a, b) => a - b), [10, 15, 20]);
  assert.equal(recs.get(15).weight, 47.5);
  assert.equal(recs.get(20).weight, 45);
  // The 15-rep 47.5 set proves 47.5 × 10 too, so it owns the 10-rep row.
  assert.equal(recs.get(10).weight, 47.5);
  assert.equal(recs.get(10).date, '2024-12-11');
});

test('a heavier set at more reps counts toward lower rep counts', () => {
  const sets = [
    set('2024-01-01', 90, 9),
    set('2024-01-08', 100, 10), // 100×10 proves 100×9
    set('2024-01-15', 120, 5),
  ];
  const recs = repRecords(sets);
  assert.equal(recs.get(9).weight, 100);
  assert.equal(recs.get(9).date, '2024-01-08');
  assert.equal(recs.get(10).weight, 100);
  assert.equal(recs.get(5).weight, 120); // fewer reps: 100×10 doesn't beat 120×5
});

test('cascaded records credit whichever set achieved the weight first', () => {
  const sets = [
    set('2024-01-01', 100, 9),  // 100 for ≥9 reps, first
    set('2024-02-01', 100, 12), // same weight at more reps, later
  ];
  const recs = repRecords(sets);
  assert.equal(recs.get(9).date, '2024-01-01');
  assert.equal(recs.get(12).date, '2024-02-01');
});

test('every trophy set is reflected in the rep records table', () => {
  const sets = [
    set('2024-01-01', 60, 14),
    set('2024-01-08', 65, 14),
    set('2024-01-15', 70, 16),
    set('2024-01-22', 62, 18),
  ];
  const prs = computePRIds(sets, 'weight_reps');
  const recs = repRecords(sets);
  for (const s of sets.filter(x => prs.has(x.id))) {
    assert.ok(recs.has(s.reps), `trophy at ${s.reps} reps has a records row`);
    assert.ok(recs.get(s.reps).weight >= s.weight);
  }
});

test('repRecords keeps the earliest set on ties and ignores rep-less sets', () => {
  const sets = [
    set('2024-01-01', 50, 12),
    set('2024-02-01', 50, 12),          // same weight later — not a new record
    set('2024-03-01', 0, 0),            // no reps: ignored
  ];
  const recs = repRecords(sets);
  assert.equal(recs.size, 1);
  assert.equal(recs.get(12).date, '2024-01-01');
});

// User report: Lunges logged the set number through the weight column
// ("2 lbs" = 2nd set, the FitNotes proxy). As weight_reps the trophies land
// on early "heavier" sets; after converting to level_reps they land on real
// rep improvements per set number. Data taken from the reported history.
const lungesProxy = () => [
  set('2016-10-15', 1 * KG_PER_LB, 50), set('2016-10-15', 2 * KG_PER_LB, 50), set('2016-10-15', 3 * KG_PER_LB, 50),
  set('2016-10-19', 1 * KG_PER_LB, 50), set('2016-10-19', 2 * KG_PER_LB, 60),
  set('2016-10-27', 1 * KG_PER_LB, 75), set('2016-10-27', 2 * KG_PER_LB, 65),
  set('2016-10-31', 1 * KG_PER_LB, 75), set('2016-10-31', 2 * KG_PER_LB, 80), set('2016-10-31', 3 * KG_PER_LB, 90),
  set('2016-11-08', 1 * KG_PER_LB, 80),
];

test('proxy-encoded data converted to level_reps gets trophies on per-workout improvements', () => {
  const sets = lungesProxy().map(s => convertToLevel('weight_lbs', s));
  const prs = computePRIds(sets, 'level_reps', 'set');
  const flagged = sets.filter(s => prs.has(s.id)).map(s => `${s.date}#${s.level}`);
  assert.deepEqual(flagged, [
    '2016-10-19#2', // 60 for 1 set beats 50
    '2016-10-27#1', // 75 for 1 set beats 60
    '2016-10-27#2', // 65 for 2 sets beats 50
    '2016-10-31#2', // 80 for 1 set beats 75; 75 for 2 sets beats 65
    '2016-10-31#3', // 90 / 80 / 75 for 1 / 2 / 3 sets all beat the standing records
    // 2016-11-08#1: 80 on a lone set doesn't beat 90 for 1 set
  ]);
  const recs = setCountRecords(sets, 'level_reps');
  assert.deepEqual([...recs].map(([n, r]) => [n, r.value, r.date]), [
    [1, 90, '2016-10-31'], [2, 80, '2016-10-31'], [3, 75, '2016-10-31'],
  ]);
});

test('unconverted proxy data still yields records rows for its high rep counts', () => {
  const recs = repRecords(lungesProxy());
  assert.deepEqual([...recs.keys()].sort((a, b) => a - b), [50, 60, 65, 75, 80, 90]);
});

test('resistance-level PRs compare within a level only, first set per level never counts', () => {
  const sets = [
    set('2026-08-01', 0, 30, { level: 1 }),
    set('2026-08-01', 0, 22, { level: 2 }),
    set('2026-08-03', 0, 31, { level: 1 }), // PR
    set('2026-08-03', 0, 22, { level: 2 }), // tie: not a PR
  ];
  const prs = computePRIds(sets, 'level_reps', 'resistance');
  assert.deepEqual([...prs], [sets[2].id]);
});

// Set-numbered exercises: records are per workout by set count — the n-set
// record is the highest rep threshold that n sets of one workout all reached.
test('splitWorkouts starts a new workout when the set number does not go up, or the date changes', () => {
  const sets = [
    set('2026-08-01', 0, 10, { level: 1 }), set('2026-08-01', 0, 8, { level: 2 }),
    set('2026-08-01', 0, 12, { level: 1 }), set('2026-08-01', 0, 9, { level: 2 }), set('2026-08-01', 0, 7, { level: 3 }),
    set('2026-08-02', 0, 11, { level: 1 }),
    set('2026-08-02', 0, 11, { level: 1 }), // same set number again: a third workout
    set('2026-08-02', 0, 5, { level: 3 }),  // skipping 2 stays in the same workout
  ];
  assert.deepEqual(splitWorkouts(sets).map(w => w.map(s => s.reps)), [[10, 8], [12, 9, 7], [11], [11, 5]]);
});

test('set-count records: 10, 8, 12 reps → 1 set 12, 2 sets 10, 3 sets 8', () => {
  const sets = [
    set('2026-08-01', 0, 10, { level: 1 }),
    set('2026-08-01', 0, 8, { level: 2 }),
    set('2026-08-01', 0, 12, { level: 3 }),
  ];
  const recs = setCountRecords(sets, 'level_reps');
  assert.deepEqual([...recs].map(([n, r]) => [n, r.value]), [[1, 12], [2, 10], [3, 8]]);
  for (const r of recs.values()) assert.equal(r.date, '2026-08-01');
});

test('set-count records: two workouts in a day count independently, ties go to the earlier one', () => {
  const sets = [
    set('2026-08-01', 0, 10, { level: 1 }), set('2026-08-01', 0, 9, { level: 2 }),
    set('2026-08-01', 0, 12, { level: 1 }), set('2026-08-01', 0, 8, { level: 2 }), set('2026-08-01', 0, 7, { level: 3 }),
    set('2026-08-05', 0, 12, { level: 1 }), set('2026-08-05', 0, 9, { level: 2 }), // ties 1-set and 2-set records
  ];
  const recs = setCountRecords(sets, 'level_reps');
  assert.deepEqual([...recs].map(([n, r]) => [n, r.value, r.date]), [
    [1, 12, '2026-08-01'], // second workout's 12
    [2, 9, '2026-08-01'],  // first workout: both sets ≥ 9; the second only managed 8
    [3, 7, '2026-08-01'],
  ]);
  assert.deepEqual(recs.get(2).sets.map(s => s.reps), [10, 9]);
  // Monotonically decreasing by construction.
  const vals = [...recs.values()].map(r => r.value);
  for (let i = 1; i < vals.length; i++) assert.ok(vals[i] <= vals[i - 1]);
});

test('set-numbered PRs: a set earns a trophy when it lifts any set-count threshold past the record', () => {
  const sets = [
    set('2026-08-01', 0, 10, { level: 1 }), // first workout: nothing to beat
    set('2026-08-01', 0, 8, { level: 2 }),
    set('2026-08-01', 0, 12, { level: 3 }), // 12 for 1 set beats this workout's 10
    set('2026-08-03', 0, 11, { level: 1 }), // 11 < 12
    set('2026-08-03', 0, 11, { level: 2 }), // 11 for 2 sets beats 10
    set('2026-08-03', 0, 8, { level: 3 }),  // 8 for 3 sets ties, not a PR
    set('2026-08-05', 0, 9, { level: 1 }),
    set('2026-08-05', 0, 9, { level: 2 }),
    set('2026-08-05', 0, 9, { level: 3 }),  // 9 for 3 sets beats 8
    set('2026-08-05', 0, 6, { level: 4 }),  // first ever 4th set: no record to beat
  ];
  const prs = computePRIds(sets, 'level_reps', 'set');
  assert.deepEqual([...prs].sort((a, b) => a - b), [sets[2].id, sets[4].id, sets[8].id]);
  // levelKind defaults to set-number semantics, matching the app's default.
  assert.deepEqual([...computePRIds(sets, 'level_reps')], [...prs]);
});

test('set-numbered timed exercises use time as the value', () => {
  const sets = [
    set('2026-08-01', 0, 0, { level: 1, time: 60 }),
    set('2026-08-01', 0, 0, { level: 2, time: 45 }),
    set('2026-08-03', 0, 0, { level: 1, time: 50 }),
    set('2026-08-03', 0, 0, { level: 2, time: 50 }), // 50 for 2 sets beats 45
  ];
  const recs = setCountRecords(sets, 'level_time');
  assert.deepEqual([...recs].map(([n, r]) => [n, r.value, r.date]), [[1, 60, '2026-08-01'], [2, 50, '2026-08-03']]);
  assert.deepEqual([...computePRIds(sets, 'level_time', 'set')], [sets[3].id]);
});

test('cardio PRs: longest distance ever; duration-only sets track time', () => {
  const sets = [
    set('2026-01-01', 0, 0, { distance: 3000 }),
    set('2026-01-05', 0, 0, { distance: 5000 }), // PR
    set('2026-01-08', 0, 0, { distance: 4000 }),
    set('2026-01-10', 0, 0, { time: 1200 }),
    set('2026-01-12', 0, 0, { time: 1500 }),     // PR
  ];
  const prs = computePRIds(sets, 'distance_time');
  assert.deepEqual([...prs].sort(), [sets[1].id, sets[4].id].sort());
});

test('workoutScores weight_reps: best Epley 1RM + later sets\' rep parts × ½, ¼ …', () => {
  const sets = [
    set('2024-01-01', 100, 1), set('2024-01-01', 90, 5), // 105 + ½ × 100 × 1 / 30
    set('2024-01-08', 75, 12),                          // 105
    set('2024-01-15', 60, 5), set('2024-01-15', 60, 5), set('2024-01-15', 60, 5), // 70 + 10 × (½ + ¼)
  ];
  const sc = workoutScores(sets, 'weight_reps');
  assert.deepEqual(sc.map(p => p.date), ['2024-01-01', '2024-01-08', '2024-01-15']);
  assert.ok(Math.abs(sc[0].score - (105 + 50 / 30)) < 1e-9);
  assert.ok(Math.abs(sc[1].score - 105) < 1e-9);
  assert.ok(Math.abs(sc[2].score - 77.5) < 1e-9);
  // the weight counts once: 70 × 3 + 70 × 2 (77 + ½ × 4⅔) loses to 70 × 5 (81⅔)
  const [split, single] = workoutScores([set('2024-03-01', 70, 3), set('2024-03-01', 70, 2),
    set('2024-03-02', 70, 5)], 'weight_reps').map(p => p.score);
  assert.ok(Math.abs(split - (77 + 70 / 30)) < 1e-9);
  assert.ok(single > split);
  // 8 + 8 beats 8 + 7; an extra (warm-up) set never lowers the score
  const day = (date, ...reps) => reps.map(r => set(date, 100, r));
  const [a, b, c] = workoutScores([...day('2024-02-01', 8, 7), ...day('2024-02-02', 8, 8),
    ...day('2024-02-03', 8, 8), set('2024-02-03', 40, 10)], 'weight_reps').map(p => p.score);
  assert.ok(b > a && c > b);
  assert.ok(c < 2 * epley1RM(100, 8)); // capped at twice the best set
  assert.ok(Math.abs(dayScore(day('x', 5, 5, 5), s => s.reps) - 8.75) < 1e-9);
  // never weighted → bodyweight, scored by reps
  assert.deepEqual(workoutScores([set('2024-01-01', 0, 20), set('2024-01-02', 0, 25)], 'weight_reps')
    .map(p => p.score), [20, 25]);
});

test('workoutScores distance_time: 5K-equivalent speed, faster scores higher', () => {
  const run = (date, distance, time) => set(date, 0, 0, { distance, time });
  const sc = workoutScores([
    run('2024-02-01', 5000, 1500),  // 25:00 5K
    run('2024-02-08', 10000, 3000), // 50:00 10K ≈ 24:00 5K
    run('2024-02-15', 0, 7200),     // time only: no score once runs have both
  ], 'distance_time');
  assert.equal(sc.length, 2);
  assert.ok(Math.abs(sc[0].score - 5000 / 1500) < 1e-9);
  assert.ok(Math.abs(sc[1].score - 5000 / riegelTime(3000, 10000)) < 1e-9);
  assert.ok(sc[1].score > sc[0].score);
  assert.deepEqual(workoutScores([run('2024-03-01', 0, 600), run('2024-03-02', 0, 900)], 'distance_time')
    .map(p => p.score), [600, 900]);
});

test('workoutScores level types: set scores, resistance scores level × minutes / reps', () => {
  const lv = (date, level, reps, time = 0) => set(date, 0, reps, { level, time });
  assert.deepEqual(workoutScores([lv('2024-04-01', 1, 20), lv('2024-04-01', 2, 25), lv('2024-04-02', 1, 22)], 'level_reps')
    .map(p => p.score), [35, 22]);
  const bike = [lv('2024-04-01', 8, 0, 1200), lv('2024-04-02', 10, 0, 600), lv('2024-04-03', 8, 0, 300),
    lv('2024-04-03', 10, 0, 900)];
  // every day scores, whatever its level: 8 × 20 min, 10 × 10 min, 10 × 15 + ½ × 8 × 5
  assert.deepEqual(workoutScores(bike, 'level_time', 'resistance').map(p => p.score), [160, 100, 170]);
  // 60 min at level 10 beats 30 min at level 5
  assert.ok(workoutScores([lv('2022-05-19', 10, 0, 3600), lv('2026-11-06', 5, 0, 1800)], 'level_time', 'resistance')
    .map(p => p.score).join() === '600,150');
  const bands = [lv('2024-05-01', 3, 20), lv('2024-05-02', 2, 40)];
  assert.deepEqual(workoutScores(bands, 'level_reps', 'resistance').map(p => p.score), [60, 80]);
});

test('scoreBar: recent fill and ticks, 12-month and all-time bests', () => {
  const sc = [
    { date: '2023-01-01', score: 150 }, // all-time best, > 12 months ago
    { date: '2026-03-01', score: 100 }, // 12-month low
    { date: '2026-06-01', score: 130 }, // 12-month best
    { date: '2026-10-20', score: 118 }, // recent
    { date: '2026-11-05', score: 120 }, // recent best
  ];
  const b = scoreBar(sc, '2026-11-06', 28);
  assert.equal(b.hi, 150);
  assert.equal(b.lo, 75); // 50% of the all-time best
  assert.ok(Math.abs(b.fill.pos - 60) < 1e-9); // 120 is 60% of the way from 75 to 150
  assert.equal(b.fill.date, '2026-11-05');
  assert.deepEqual(b.ticks.map(t => t.ageDays), [17, 1]);
  assert.equal(b.year.date, '2026-06-01');
  assert.equal(b.all.date, '2023-01-01');
  assert.equal(b.all.pos, 100);
  assert.ok(b.ticks[0].pos < b.fill.pos && b.fill.pos < b.year.pos && b.year.pos < 100);
  assert.equal(scoreBar(sc.slice(0, 3), '2026-11-06', 28), null); // nothing recent
  // a single workout fills the whole bar
  assert.equal(scoreBar([{ date: '2026-11-05', score: 50 }], '2026-11-06').fill.pos, 100);
  assert.ok(!b.all.off && !b.year.off);
  // layers rank recent workouts by score, not date: 3rd best, 2nd best, best
  assert.deepEqual(b.layers.map(Math.round), [57, 57, 60]); // only 2 recent: 118 repeats
  const lay = scoreBar([
    { date: '2025-01-01', score: 200 },
    { date: '2026-10-12', score: 160 }, { date: '2026-10-20', score: 190 },
    { date: '2026-10-28', score: 150 }, { date: '2026-11-05', score: 170 },
  ], '2026-11-06').layers;
  assert.deepEqual(lay, [60, 70, 90]); // 160, 170, 190 on a 100–200 bar; the newest (170) isn't the best
  // a low recent best slides the window down (same length) so it sits 25% along;
  // the all-time best goes off the right edge, older recent workouts pin at 0
  const ell = scoreBar([
    { date: '2022-05-19', score: 600 }, // level 10 × 60 min
    { date: '2026-10-15', score: 100 },
    { date: '2026-11-05', score: 300 }, // level 10 × 30 min
  ], '2026-11-06');
  assert.equal(ell.hi - ell.lo, 300);
  assert.equal(ell.lo, 225);
  assert.ok(Math.abs(ell.fill.pos - 25) < 1e-9);
  assert.deepEqual(ell.ticks.map(t => t.pos), [0, 25]);
  assert.ok(ell.all.off);
  // the window starts sliding only once the best recent workout is below 62.5%
  assert.equal(scoreBar([{ date: '2025-01-01', score: 100 }, { date: '2026-11-05', score: 70 }], '2026-11-06').lo, 50);
  const edge = scoreBar([{ date: '2025-01-01', score: 100 }, { date: '2026-11-05', score: 60 }], '2026-11-06');
  assert.ok(Math.abs(edge.lo - 47.5) < 1e-9 && edge.all.off);
});

console.log(`${passed} tests passed`);
