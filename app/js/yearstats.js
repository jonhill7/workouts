// Year-to-date effort stats. Pure functions over the sets store (no DOM or
// IndexedDB), so they're unit-testable under Node and always derived from
// history: edits, deletes and imports update every number for free.

import { computePRIds } from './records.js';

const byDateSeq = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.seq ?? 0) - (b.seq ?? 0));

// Every PR set id across all exercises. PRs depend on everything logged
// before, so this runs over full history; yearStats then counts the ones that
// fall inside its date range.
export function allPRIds(sets, exercises) {
  const exById = new Map(exercises.map(e => [e.id, e]));
  const byEx = new Map();
  for (const s of sets) {
    let list = byEx.get(s.exerciseId);
    if (!list) byEx.set(s.exerciseId, list = []);
    list.push(s);
  }
  const ids = new Set();
  for (const [exId, list] of byEx) {
    const ex = exById.get(exId);
    if (!ex) continue;
    list.sort(byDateSeq);
    for (const id of computePRIds(list, ex.type, ex.levelKind)) ids.add(id);
  }
  return ids;
}

// Weeks start on Monday. A 'YYYY-MM-DD' maps to the Monday on or before it
// (as a 'YYYY-MM-DD'), parsed as UTC so day arithmetic is exact.
const DAY_MS = 86_400_000;
const utc = d => Date.parse(d + 'T00:00:00Z');
const iso = ms => new Date(ms).toISOString().slice(0, 10);
export function weekStart(date) {
  const ms = utc(date);
  const dow = (new Date(ms).getUTCDay() + 6) % 7; // Mon=0 … Sun=6
  return iso(ms - dow * DAY_MS);
}

// Calendar weeks (Monday-start) touched between Jan 1 and `through`, counting
// the partial week Jan 1 falls in. Dec 31 of a year is 53 when Jan 1 isn't a
// Monday, which is what a "weeks trained of N" line should divide by.
export function weeksElapsed(year, through) {
  const first = utc(weekStart(`${year}-01-01`));
  return Math.floor((utc(weekStart(through)) - first) / (7 * DAY_MS)) + 1;
}

// The same month-day one year earlier, for "last year at this point". Feb 29
// needs no special case: string comparison against '2025-02-29' still keeps
// every day through Feb 28.
export const sameDayYearBefore = through => `${Number(through.slice(0, 4)) - 1}${through.slice(4)}`;

const TIMED = new Set(['distance_time', 'level_time', 'level_distance', 'intensity_time']);
const REPS = new Set(['weight_reps', 'level_reps']);

// Totals for Jan 1 … `through` of `year` (through defaults to Dec 31).
// `prIds` is allPRIds over full history. Returns:
//   workouts        distinct days with at least one set
//   sets, prs       sets logged; how many of them were 🏆 PRs
//   weeksTrained    Monday-start weeks with a workout, of weeksElapsed
//   longestStreak   most weeks in a row with a workout, inside the year
//   currentStreak   weeks in a row ending this week (or last week, since
//                   this week isn't over yet), 0 once a week is missed
//   volumeKg        weight × reps over weighted sets
//   reps            reps over rep-counted sets
//   timedSec        time over timed sets (cardio, holds, intensity)
//   intensitySec    [_, easy, medium, hard] seconds on Intensity / Time sets
//   distanceM       distance over distance sets
//   months          workouts per month, Jan … Dec
//   top             exercises by workout days, most first: {exerciseId, days, sets}
export function yearStats({ sets, exercises, prIds = new Set(), year, through = `${year}-12-31` }) {
  const from = `${year}-01-01`;
  const typeOf = new Map(exercises.map(e => [e.id, e.type]));
  const days = new Set();
  const weeks = new Set();
  const months = Array(12).fill(0);
  const exDays = new Map(); // exerciseId → {days:Set, sets}
  const out = {
    year, through, workouts: 0, sets: 0, prs: 0, weeksTrained: 0,
    weeksElapsed: weeksElapsed(year, through), longestStreak: 0, currentStreak: 0,
    volumeKg: 0, reps: 0, timedSec: 0, intensitySec: [0, 0, 0, 0], distanceM: 0,
    months, top: [],
  };
  for (const s of sets) {
    if (!(s.date >= from && s.date <= through)) continue;
    const type = typeOf.get(s.exerciseId);
    if (!type) continue; // orphaned set of a deleted exercise
    out.sets++;
    if (prIds.has(s.id)) out.prs++;
    if (!days.has(s.date)) {
      days.add(s.date);
      weeks.add(weekStart(s.date));
      months[Number(s.date.slice(5, 7)) - 1]++;
    }
    let e = exDays.get(s.exerciseId);
    if (!e) exDays.set(s.exerciseId, e = { days: new Set(), sets: 0 });
    e.days.add(s.date);
    e.sets++;
    if (type === 'weight_reps' && s.weight > 0 && s.reps > 0) out.volumeKg += s.weight * s.reps;
    if (REPS.has(type) && s.reps > 0) out.reps += s.reps;
    if (TIMED.has(type) && s.time > 0) {
      out.timedSec += s.time;
      if (type === 'intensity_time' && s.intensity > 0) out.intensitySec[s.intensity] += s.time;
    }
    if ((type === 'distance_time' || type === 'level_distance') && s.distance > 0) out.distanceM += s.distance;
  }
  out.workouts = days.size;
  out.weeksTrained = weeks.size;

  // Streaks over Monday keys, which are exactly 7 days apart when consecutive.
  const wk = [...weeks].sort();
  let run = 0, prev = null;
  for (const w of wk) {
    run = prev && utc(w) - utc(prev) === 7 * DAY_MS ? run + 1 : 1;
    out.longestStreak = Math.max(out.longestStreak, run);
    prev = w;
  }
  const thisWeek = weekStart(through);
  const lastWeek = iso(utc(thisWeek) - 7 * DAY_MS);
  if (prev === thisWeek || prev === lastWeek) out.currentStreak = run;

  out.top = [...exDays].map(([exerciseId, e]) => ({ exerciseId, days: e.days.size, sets: e.sets }))
    .sort((a, b) => b.days - a.days || b.sets - a.sets);
  return out;
}

// Years with any logged set, newest first, always including `currentYear`.
export function yearsWithData(sets, currentYear) {
  const ys = new Set([currentYear]);
  for (const s of sets) if (s.date) ys.add(Number(s.date.slice(0, 4)));
  return [...ys].sort((a, b) => b - a);
}
