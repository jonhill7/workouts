// Intensity / Time exercises: each set is an intensity (easy, medium or hard)
// and a duration. Pure functions only (no DOM or IndexedDB), so this module
// is unit-testable under Node.
//
// A set stores `intensity` as 1 (easy), 2 (medium) or 3 (hard), and `time` in
// seconds. 0 means "not set yet" (history that hasn't been sorted into a
// bucket).
//
// Converting history: an exercise switched to Intensity / Time keeps every
// set's original numbers (level, weight, distance, reps) and adds an
// intensity worked out from one of them with two thresholds:
//
//   value <  medium        → easy
//   medium <= value < hard → medium
//   value >= hard          → hard
//
// The rule is saved on the exercise as `intensityFrom`, so the history can be
// re-sorted later with other thresholds (nothing was thrown away), and every
// future FitNotes import sorts its rows the same way.

import { convertToLevel, LEVEL_SOURCES, KG_PER_LB } from './importer.js';

export const INTENSITIES = [
  { id: 1, key: 'easy', label: 'Easy', short: 'E' },
  { id: 2, key: 'medium', label: 'Medium', short: 'M' },
  { id: 3, key: 'hard', label: 'Hard', short: 'H' },
];
export const intensityLabel = i => INTENSITIES[i - 1]?.label || '';

// Score points per minute at each intensity: 1 easy, 2 medium, 3 hard. This
// is the three-zone training load (Lucia's TRIMP): minutes in each zone
// weighted 1, 2, 3, so 20 hard minutes count the same as 60 easy ones.
export const INTENSITY_WEIGHT = [0, 1, 2, 3];

const MI = 1609.344;

// What an old set's number can be read from. `read` takes a stored set
// (weight/distance/time) or an import row (weightKg/distanceM/timeSec) and
// returns the value in the unit shown, or 0 when the set has none.
const w = s => s.weightKg ?? s.weight ?? 0;
const d = s => s.distanceM ?? s.distance ?? 0;
const t = s => s.timeSec ?? s.time ?? 0;
export const INTENSITY_SOURCES = {
  level: { label: 'Level', unit: '', read: s => s.level || 0 },
  weight_lbs: { label: 'Weight (lbs)', unit: 'lbs', read: s => w(s) / KG_PER_LB },
  weight_kg: { label: 'Weight (kg)', unit: 'kg', read: s => w(s) },
  reps: { label: 'Reps', unit: 'reps', read: s => s.reps || 0 },
  distance_mi: { label: 'Distance (miles)', unit: 'mi', read: s => d(s) / MI },
  distance_km: { label: 'Distance (km)', unit: 'km', read: s => d(s) / 1000 },
  speed_mph: { label: 'Speed (mph, from distance ÷ time)', unit: 'mph',
    read: s => (d(s) > 0 && t(s) > 0 ? d(s) / MI / (t(s) / 3600) : 0) },
  speed_kmh: { label: 'Speed (km/h, from distance ÷ time)', unit: 'km/h',
    read: s => (d(s) > 0 && t(s) > 0 ? d(s) / 1000 / (t(s) / 3600) : 0) },
};

// Bucket a value with the rule's thresholds; 0 when there's no value.
export function bucket(value, { medium, hard }) {
  if (!(value > 0)) return 0;
  if (value >= hard) return 3;
  if (value >= medium) return 2;
  return 1;
}

// The source value of a set under a rule. A level hiding in the weight or
// distance field of a raw FitNotes row (the exercise's levelFrom) is read
// out first, so imports and stored sets give the same answer.
export function sourceValue(rule, s, levelFrom) {
  const src = INTENSITY_SOURCES[rule?.source];
  if (!src) return 0;
  if (rule.source === 'level' && !(s.level > 0) && LEVEL_SOURCES[levelFrom]) s = convertToLevel(levelFrom, s);
  return src.read(s);
}

// Copy of a set/row with its intensity (and time, when it was logged as
// Reps = minutes) filled in from the rule. A set with no source value is
// returned unchanged, so sets logged as Intensity / Time keep theirs.
// The original numbers stay on the set, which is what lets a later
// re-sort with different thresholds work.
export function convertToIntensity(rule, s, levelFrom) {
  let out = s;
  if (rule?.source === 'level' && !(s.level > 0) && LEVEL_SOURCES[levelFrom]) out = convertToLevel(levelFrom, s);
  const intensity = bucket(sourceValue(rule, out, levelFrom), rule || {});
  if (!intensity) return s;
  out = { ...out, intensity };
  const timeField = 'timeSec' in out ? 'timeSec' : 'time';
  if (rule.timeFromReps && !(out[timeField] > 0) && out.reps > 0) out[timeField] = Math.round(out.reps * 60);
  return out;
}

// Starting thresholds for the conversion dialog: split the logged values
// into thirds, so each bucket starts with about as many sets.
export function suggestThresholds(values) {
  const v = values.filter(x => x > 0).sort((a, b) => a - b);
  if (!v.length) return { medium: 0, hard: 0 };
  const round = x => (x >= 10 ? Math.round(x) : Math.round(x * 10) / 10);
  const medium = round(v[Math.floor(v.length / 3)]);
  let hard = round(v[Math.floor((2 * v.length) / 3)]);
  if (hard <= medium) hard = round(v.find(x => round(x) > medium) ?? medium + 1);
  return { medium, hard };
}

// How a rule sorts a list of sets, for the dialog's preview: per bucket the
// count and the range of source values, plus how many sets have no value
// (left alone) and how many will still have no time.
export function previewConversion(rule, sets, levelFrom) {
  const buckets = INTENSITIES.map(i => ({ ...i, count: 0, min: Infinity, max: -Infinity }));
  let noValue = 0, noTime = 0;
  for (const s of sets) {
    const v = sourceValue(rule, s, levelFrom);
    const b = bucket(v, rule);
    if (!b) { noValue++; continue; }
    const k = buckets[b - 1];
    k.count++;
    k.min = Math.min(k.min, v);
    k.max = Math.max(k.max, v);
    if (!(convertToIntensity(rule, s, levelFrom).time > 0)) noTime++;
  }
  return { buckets, noValue, noTime };
}

// FitNotes has no intensity column, so CSV exports carry it as a tag at the
// start of the comment ("[Hard] felt good"), and imports read it back.
const TAG_RE = /^\[(easy|medium|hard)\]\s*/i;
export function tagComment(intensity, comment) {
  const label = intensityLabel(intensity);
  if (!label) return comment || '';
  return comment ? `[${label}] ${comment}` : `[${label}]`;
}
export function readCommentTag(comment) {
  const m = TAG_RE.exec(comment || '');
  if (!m) return { intensity: 0, comment: comment || '' };
  const intensity = INTENSITIES.find(i => i.key === m[1].toLowerCase()).id;
  return { intensity, comment: (comment || '').slice(m[0].length) };
}

// An import row for an Intensity / Time exercise. A level hiding in a proxy
// field (the exercise's levelFrom, kept from when it was a level type) is
// read out first, as for level types, so the row's dedupe key matches the
// stored set. Then a tag in the comment (this app's own export) gives the
// intensity; without one, the exercise's rule sorts the row.
export function importIntensityRow(ex, r) {
  if (LEVEL_SOURCES[ex.levelFrom]) r = convertToLevel(ex.levelFrom, r);
  const tag = readCommentTag(r.comment);
  const conv = ex.intensityFrom ? convertToIntensity(ex.intensityFrom, r) : r;
  return tag.intensity ? { ...conv, intensity: tag.intensity, comment: tag.comment } : conv;
}
