// Unit tests for Intensity / Time: sorting history into easy / medium / hard,
// the training-load Score, PRs, records, and the CSV round trip.
// Run: node tests/intensity.test.mjs
import { strict as assert } from 'node:assert';
import { KG_PER_LB, parseFitNotesCSV, setKey } from '../app/js/importer.js';
import {
  bucket, sourceValue, convertToIntensity, suggestThresholds, previewConversion,
  tagComment, readCommentTag, importIntensityRow,
} from '../app/js/intensity.js';
import { computePRIds, workoutScores, intensityRecords, scoreInfo } from '../app/js/records.js';
import { buildCSV } from '../app/js/exporter.js';

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('  ✓', name); };

const rule = { source: 'level', medium: 6, hard: 10 };

test('bucket: below medium is easy, medium up to hard is medium, hard and up is hard', () => {
  assert.equal(bucket(0, rule), 0);
  assert.equal(bucket(1, rule), 1);
  assert.equal(bucket(5.9, rule), 1);
  assert.equal(bucket(6, rule), 2);
  assert.equal(bucket(9, rule), 2);
  assert.equal(bucket(10, rule), 3);
  assert.equal(bucket(20, rule), 3);
});

test('convertToIntensity keeps the original numbers and leaves value-less sets alone', () => {
  const s = { id: 1, date: '2026-01-01', level: 8, time: 1800, weight: 0, reps: 0 };
  const c = convertToIntensity(rule, s);
  assert.equal(c.intensity, 2);
  assert.equal(c.level, 8);
  assert.equal(c.time, 1800);
  const native = { id: 2, level: 0, time: 600, intensity: 3 };
  assert.equal(convertToIntensity(rule, native), native);
  // Re-sorting with other thresholds just works, since the level is still there.
  assert.equal(convertToIntensity({ ...rule, hard: 8 }, c).intensity, 3);
});

test('weight and speed sources; time logged as Reps (minutes)', () => {
  const bike = { weight: 12 * KG_PER_LB, reps: 30, time: 0 };
  const r = { source: 'weight_lbs', medium: 8, hard: 12, timeFromReps: true };
  const c = convertToIntensity(r, bike);
  assert.equal(c.intensity, 3);
  assert.equal(c.time, 1800);
  assert.equal(c.reps, 30); // kept for a later re-sort
  const run = { distance: 1609.344 * 3, time: 30 * 60 }; // 6 mph
  assert.ok(Math.abs(sourceValue({ source: 'speed_mph' }, run) - 6) < 1e-9);
  assert.equal(convertToIntensity({ source: 'speed_mph', medium: 5, hard: 7 }, run).intensity, 2);
});

test('a level still hiding in a raw FitNotes row is read via levelFrom', () => {
  const row = { weightKg: 11 * KG_PER_LB, reps: 0, distanceM: 0, timeSec: 1200, comment: '' };
  const c = convertToIntensity(rule, row, 'weight_lbs');
  assert.equal(c.level, 11);
  assert.equal(c.weightKg, 0);
  assert.equal(c.intensity, 3);
});

test('suggestThresholds splits values into thirds; preview counts each bucket', () => {
  const vals = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  assert.deepEqual(suggestThresholds(vals), { medium: 4, hard: 7 });
  assert.deepEqual(suggestThresholds([5, 5, 5, 8]), { medium: 5, hard: 8 });
  const sets = vals.map((level, i) => ({ id: i, level, time: 600 })).concat([{ id: 99, level: 0, time: 0 }]);
  const p = previewConversion({ source: 'level', medium: 4, hard: 7 }, sets);
  assert.deepEqual(p.buckets.map(b => b.count), [3, 3, 3]);
  assert.deepEqual([p.buckets[2].min, p.buckets[2].max], [7, 9]);
  assert.equal(p.noValue, 1);
  assert.equal(p.noTime, 0);
});

test('Score: minutes × 1 / 2 / 3, every set added in full', () => {
  const sets = [
    { date: '2026-01-01', intensity: 1, time: 10 * 60 },
    { date: '2026-01-01', intensity: 3, time: 20 * 60 },
    { date: '2026-01-01', intensity: 1, time: 5 * 60 },
    { date: '2026-01-02', intensity: 2, time: 30 * 60 },
    { date: '2026-01-03', intensity: 0, time: 30 * 60 }, // unsorted: no score
  ];
  assert.equal(scoreInfo(sets, 'intensity_time').mode, 'load');
  assert.deepEqual(workoutScores(sets, 'intensity_time'), [
    { date: '2026-01-01', score: 10 + 60 + 5 },
    { date: '2026-01-02', score: 60 },
  ]);
});

test('PRs: longer than any earlier set at the same intensity or harder', () => {
  const sets = [
    { id: 1, intensity: 2, time: 1200 }, // first set: no PR
    { id: 2, intensity: 2, time: 1500 }, // PR
    { id: 3, intensity: 3, time: 600 },  // first hard: no PR
    { id: 4, intensity: 1, time: 1400 }, // medium 1500 already beats it
    { id: 5, intensity: 1, time: 1600 }, // PR
    { id: 6, intensity: 3, time: 900 },  // PR (hard)
    { id: 7, intensity: 2, time: 1500 }, // tie: no PR
  ];
  assert.deepEqual([...computePRIds(sets, 'intensity_time')], [2, 5, 6]);
});

test('records carry a harder set down to easier rows', () => {
  const sets = [
    { date: '2026-01-01', intensity: 3, time: 1800 },
    { date: '2026-01-01', intensity: 3, time: 600 },
    { date: '2026-01-02', intensity: 2, time: 1200 },
    { date: '2026-01-03', intensity: 1, time: 3600 },
  ];
  const r = intensityRecords(sets);
  assert.deepEqual(r.map(x => x.intensity), [3, 2, 1]);
  assert.deepEqual(r.map(x => x.longest.time), [1800, 1800, 3600]);
  assert.deepEqual(r.map(x => x.mostInDay.time), [2400, 1200, 3600]);
});

test('comment tags round-trip', () => {
  assert.equal(tagComment(3, 'felt good'), '[Hard] felt good');
  assert.equal(tagComment(1, ''), '[Easy]');
  assert.equal(tagComment(0, 'x'), 'x');
  assert.deepEqual(readCommentTag('[Medium] ok'), { intensity: 2, comment: 'ok' });
  assert.deepEqual(readCommentTag('[hard]'), { intensity: 3, comment: '' });
  assert.deepEqual(readCommentTag('plain'), { intensity: 0, comment: 'plain' });
});

test('CSV export → import keeps intensity and dedupes against stored sets', () => {
  const ex = {
    id: 1, name: 'Stationary Bike', nameLower: 'stationary bike', categoryId: 1, type: 'intensity_time',
    levelFrom: 'weight_lbs_time_reps', intensityFrom: { source: 'level', medium: 6, hard: 10 },
  };
  const stored = [
    // converted from Level / Time: level kept, intensity added
    { id: 1, exerciseId: 1, date: '2026-01-01', weight: 0, reps: 0, distance: 0, time: 1800, level: 11, intensity: 3, comment: '' },
    // logged as Intensity / Time
    { id: 2, exerciseId: 1, date: '2026-01-02', weight: 0, reps: 0, distance: 0, time: 1200, level: 0, intensity: 1, comment: 'recovery' },
  ];
  const csv = buildCSV({ sets: stored, exercises: [ex], categories: [{ id: 1, name: 'Cardio' }], unit: 'lbs' });
  const lines = csv.trim().split('\r\n');
  assert.equal(lines[1], '2026-01-01,Stationary Bike,Cardio,11,lbs,,,,30:00,[Hard]');
  assert.equal(lines[2], '2026-01-02,Stationary Bike,Cardio,,,,,,20:00,[Easy] recovery');
  const { rows } = parseFitNotesCSV(csv);
  const back = rows.map(r => importIntensityRow(ex, r));
  assert.deepEqual(back.map(r => r.intensity), [3, 1]);
  back.forEach((r, i) => assert.equal(setKey('stationary bike', r), setKey('stationary bike', stored[i])));
  // A raw FitNotes row (no tag) is sorted by the saved rule.
  const raw = importIntensityRow(ex, { date: '2026-02-01', weightKg: 7 * KG_PER_LB, reps: 25, distanceM: 0, timeSec: 0, comment: '' });
  assert.equal(raw.level, 7);
  assert.equal(raw.time ?? raw.timeSec, 1500);
  assert.equal(raw.intensity, 2);
});

console.log(`\n${passed} intensity tests passed`);
