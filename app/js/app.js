import * as db from './db.js';
import {
  KG_PER_LB, parseFitNotesCSV, setKey, inferType, timeToString,
  LEVEL_TYPES, LEVEL_SOURCES, DEFAULT_LEVEL_SOURCE, levelFromSet, convertToLevel,
  levelSourcesFor, rawProxyValue, hasStrandedRepsTime, recoverRepsTime,
  needsDistance, biggestGapCutoff, fitMetersPerMin, planDistanceConversion,
} from './importer.js';
import { loadSqlJs, looksLikeSQLite, parseFitNotesDB } from './fitnotes-db.js';
import {
  computePRIds, repRecords, setCountRecords, workoutScores, dayScore, scoreBar, scoreInfo, epley1RM, EQUIV_DIST_M,
  intensityRecords,
} from './records.js';
import {
  INTENSITIES, INTENSITY_SOURCES, INTENSITY_WEIGHT, intensityLabel, sourceValue, convertToIntensity,
  suggestThresholds, previewConversion, importIntensityRow,
} from './intensity.js';
import * as exporter from './exporter.js';
import { renderLineChart } from './charts.js';
import {
  routineStats, routineItems, dayProgress, glowLevel,
  MAX_GAP_DAYS, DEFAULT_SETS, PARTIAL_THRESHOLD,
} from './streaks.js';
import {
  PROGRAMS, COURSES, COURSE_EXERCISES, programById, courseById, programOfCourse,
  dayLabel, daySetCount, blockTarget, nextDayIndex, courseStreak, weekCount,
} from './courses.js';
import { allPRIds, yearStats, yearsWithData, sameDayYearBefore } from './yearstats.js';

export const APP_VERSION = '1.17.0';

// ---------------------------------------------------------------------------
// Small DOM + formatting helpers

const $app = () => document.getElementById('app');

// Monochrome Material-style icons drawn in currentColor, so they inherit the
// app bar's white (or a list's gray) instead of rendering as colorful emoji.
const ICONS = {
  back: 'M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z',
  calendar: 'M20 3h-1V1h-2v2H7V1H5v2H4c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 18H4V8h16v13z',
  routines: 'M19 5v14H5V5h14m0-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-8 4h6v2h-6V7zm0 4h6v2h-6v-2zm0 4h6v2h-6v-2zM7 7h2v2H7V7zm0 4h2v2H7v-2zm0 4h2v2H7v-2z',
  settings: 'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z',
  today: 'M13 3c-4.97 0-9 4.03-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42C8.27 19.99 10.51 21 13 21c4.97 0 9-4.03 9-9s-4.03-9-9-9zm-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8h-1.5z',
  pencil: 'M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z',
  plus: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
  stats: 'M5 9.2h3V19H5V9.2zM10.6 5h2.8v14h-2.8V5zm5.6 8H19v6h-2.8v-6z',
  flame: 'M13.5.67s.74 2.65.74 4.8c0 2.06-1.35 3.73-3.41 3.73-2.07 0-3.63-1.67-3.63-3.73l.03-.36C5.21 7.51 4 10.62 4 14c0 4.42 3.58 8 8 8s8-3.58 8-8C20 8.61 17.41 3.8 13.5.67zM11.71 19c-1.78 0-3.22-1.4-3.22-3.14 0-1.62 1.05-2.76 2.81-3.12 1.77-.36 3.6-1.21 4.62-2.58.39 1.29.59 2.65.59 4.04 0 2.65-2.15 4.8-4.8 4.8z',
};

const icon = name =>
  `<svg class="svg-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function toast(msg, ms = 2500) {
  const root = document.getElementById('toast-root');
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  root.appendChild(t);
  setTimeout(() => { t.classList.add('toast-out'); setTimeout(() => t.remove(), 300); }, ms);
}

function openModal(html) {
  const root = document.getElementById('modal-root');
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `<div class="modal-sheet" role="dialog">${html}</div>`;
  root.appendChild(backdrop);
  const close = () => backdrop.remove();
  backdrop.addEventListener('click', e => { if (e.target === backdrop) close(); });
  return { el: backdrop.firstElementChild, close };
}

function confirmDialog({ title, body, okLabel = 'OK', danger = false }) {
  return new Promise(resolve => {
    const { el, close } = openModal(`
      <h3>${esc(title)}</h3>
      <p class="modal-body">${esc(body)}</p>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-act="cancel">Cancel</button>
        <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-act="ok">${esc(okLabel)}</button>
      </div>`);
    el.querySelector('[data-act=cancel]').onclick = () => { close(); resolve(false); };
    el.querySelector('[data-act=ok]').onclick = () => { close(); resolve(true); };
  });
}

function todayStr() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function addDays(dateStr, n) {
  const d = new Date(dateStr + 'T12:00:00');
  d.setDate(d.getDate() + n);
  const p = x => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

function fmtDateHeading(dateStr) {
  if (dateStr === todayStr()) return 'Today';
  if (dateStr === addDays(todayStr(), -1)) return 'Yesterday';
  if (dateStr === addDays(todayStr(), 1)) return 'Tomorrow';
  const d = new Date(dateStr + 'T12:00:00');
  return `${WEEKDAYS[d.getDay()]}, ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}`;
}

function fmtDateLong(dateStr) {
  const d = new Date(dateStr + 'T12:00:00');
  return `${WEEKDAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

// ---------------------------------------------------------------------------
// Settings (loaded once, written through)

const DEFAULT_SETTINGS = {
  unit: 'lbs',            // 'kg' | 'lbs'
  weightIncrement: 5,     // in display units
  restSeconds: 90,
  autoBackup: 'weekly',   // 'off' | 'daily' | 'weekly'
  exSort: 'az',           // exercise list order: 'az' | 'recent' | 'most'
  lastBackupAt: 0,
  backupSnoozedUntil: 0,
  seeded: false,
};

const S = { ...DEFAULT_SETTINGS };

async function loadSettings() {
  for (const row of await db.getAll('settings')) S[row.key] = row.value;
}

async function setSetting(key, value) {
  S[key] = value;
  await db.put('settings', { key, value });
}

const getUnit = () => S.unit;
const isMetric = () => S.unit === 'kg';

function kgToDisplay(kg) { return isMetric() ? kg : kg / KG_PER_LB; }
function displayToKg(v) { return isMetric() ? v : v * KG_PER_LB; }

function fmtNum(v, decimals = 2) {
  const r = Math.round(v * 10 ** decimals) / 10 ** decimals;
  return String(parseFloat(r.toFixed(decimals)));
}

function fmtWeight(kg) { return fmtNum(kgToDisplay(kg)); }
function distUnitLabel() { return isMetric() ? 'km' : 'mi'; }
function mToDisplayDist(m) { return isMetric() ? m / 1000 : m / 1609.344; }
function displayDistToM(v) { return isMetric() ? v * 1000 : v * 1609.344; }

// Exercise types. `level` is a unit-less small integer — either the set
// number within a session (pushups: set 1, set 2…) or a resistance level
// (elliptical program, band strength); ex.levelKind says which, and only
// changes labels, prefill behavior and record wording.
const typeUsesLevel = t => LEVEL_TYPES.has(t);
const typeUsesReps = t => t === 'weight_reps' || t === 'level_reps';
const typeUsesTime = t => t === 'distance_time' || t === 'level_time' || t === 'level_distance' || t === 'intensity_time';
const typeUsesDist = t => t === 'distance_time' || t === 'level_distance';
const levelNoun = ex => ex.levelKind === 'resistance' ? 'Level' : 'Set';
const levelFieldTitle = ex => ex.levelKind === 'resistance' ? 'RESISTANCE LEVEL' : 'SET #';

// Split seconds into the tracker's three time boxes; zero fields stay blank
// so their 0 placeholder shows through.
function timeParts(sec) {
  sec = Math.max(0, Math.round(sec || 0));
  if (!sec) return { timeH: '', timeM: '', timeS: '' };
  return {
    timeH: String(Math.floor(sec / 3600) || ''),
    timeM: String(Math.floor((sec % 3600) / 60) || ''),
    timeS: String(sec % 60 || ''),
  };
}

// FitNotes shows sets as two columns: "185 lbs | 8 reps" (or distance | time).
function describeCols(s, ex) {
  if (ex.type === 'distance_time') {
    return [
      s.distance > 0 ? `${fmtNum(mToDisplayDist(s.distance))} ${distUnitLabel()}` : '—',
      s.time > 0 ? timeToString(s.time) : '—',
    ];
  }
  if (ex.type === 'level_reps') return [`${levelNoun(ex)} ${s.level || 0}`, `${s.reps} reps`];
  if (ex.type === 'intensity_time') {
    return [intensityLabel(s.intensity) || '— intensity', s.time > 0 ? timeToString(s.time) : '—'];
  }
  if (ex.type === 'level_time') {
    return [`${levelNoun(ex)} ${s.level || 0}`, s.time > 0 ? timeToString(s.time) : '—'];
  }
  if (ex.type === 'level_distance') {
    const dist = s.distance > 0 ? `${fmtNum(mToDisplayDist(s.distance))} ${distUnitLabel()}` : '—';
    return [`${levelNoun(ex)} ${s.level || 0}`, s.time > 0 ? `${dist} · ${timeToString(s.time)}` : dist];
  }
  return [`${fmtWeight(s.weight)} ${getUnit()}`, `${s.reps} reps`];
}

function setRowHTML(s, ex, i, extra = '', isPR = false) {
  const [a, b] = describeCols(s, ex);
  return `
    <div class="set-row ${extra}" ${extra ? `data-set="${s.id}"` : ''}>
      <span class="set-num">${i + 1}</span>
      <span class="set-w">${esc(a)}</span>
      <span class="set-r">${esc(b)}</span>
      <span class="set-flags">${isPR ? '<span class="pr-flag" title="Personal record">🏆</span>' : ''}${s.comment ? '<span class="set-comment-dot" title="has comment">✎</span>' : ''}</span>
    </div>`;
}

const est1RM = epley1RM; // shared with the workout Score in records.js

// A workout Score (see scoreInfo/dayScore in records.js) in display units.
// The Score is a decaying sum of set scores (best + ½ 2nd + ¼ 3rd …), so it
// is shown as points: set scores in the user's units (est. 1RM in kg or lb,
// speed in km/h or mph, distance, minutes, level × min / reps, reps).
// `value` for graphing, `text` for labels, `unit` for the graph title.
function scoreDisplay(info, score) {
  let v;
  switch (info.mode) {
    case 'e1rm': v = kgToDisplay(score); break;
    case 'speed': v = mToDisplayDist(score * 3600); break;
    case 'distance': v = mToDisplayDist(score); break;
    case 'levelDistance': v = mToDisplayDist(score); break;
    case 'time': v = score / 60; break;
    default: v = score;
  }
  return { value: v, text: `${fmtNum(v, v >= 100 ? 0 : 1)} pts`, unit: 'points' };
}

// ---------------------------------------------------------------------------
// Seed data (FitNotes-style defaults; imports merge by name)

const SEED = {
  Shoulders: ['Overhead Press', 'Seated Dumbbell Press', 'Lateral Dumbbell Raise', 'Rear Delt Fly', 'Face Pull', 'Arnold Press'],
  Chest: ['Flat Barbell Bench Press', 'Incline Barbell Bench Press', 'Flat Dumbbell Bench Press', 'Incline Dumbbell Bench Press', 'Cable Crossover', 'Dip', 'Push Up'],
  Back: ['Deadlift', 'Pull Up', 'Chin Up', 'Barbell Row', 'Seated Cable Row', 'Lat Pulldown', 'One-Arm Dumbbell Row'],
  Biceps: ['Barbell Curl', 'Dumbbell Curl', 'Hammer Curl', 'EZ-Bar Curl', 'Preacher Curl'],
  Triceps: ['Close Grip Bench Press', 'Skullcrusher', 'Cable Pushdown', 'Overhead Triceps Extension'],
  Legs: ['Barbell Squat', 'Front Squat', 'Leg Press', 'Romanian Deadlift', 'Leg Curl', 'Leg Extension', 'Walking Lunge', 'Standing Calf Raise'],
  Abs: ['Crunch', 'Plank', 'Hanging Leg Raise', 'Cable Crunch', 'Ab Wheel Rollout'],
  Cardio: ['Running', 'Walking', 'Cycling', 'Rowing Machine', 'Elliptical Trainer', 'Stair Machine'],
};

async function seedIfNeeded() {
  if (S.seeded) return;
  let seq = 0;
  for (const [catName, exercises] of Object.entries(SEED)) {
    const catId = await db.put('categories', { name: catName, nameLower: catName.toLowerCase(), sort: seq++ });
    const type = catName === 'Cardio' ? 'distance_time' : 'weight_reps';
    await db.bulkPut('exercises', exercises.map(name => ({
      name, nameLower: name.toLowerCase(), categoryId: catId, type,
    })));
  }
  await setSetting('seeded', true);
  try { await navigator.storage?.persist?.(); } catch { /* best effort */ }
}

// ---------------------------------------------------------------------------
// Navigation: a view stack wired to browser history so the Android back
// button pops screens instead of leaving the app.

const state = {
  date: todayStr(),
  stack: [],
  pickFor: null, // { routineId, depth } while picking an exercise for a routine
};

function currentView() { return state.stack[state.stack.length - 1]; }
function rerender() { currentView()(); window.scrollTo(0, 0); }

function pushView(fn) {
  state.stack.push(fn);
  history.pushState({ depth: state.stack.length }, '');
  rerender();
}

function replaceView(fn) {
  state.stack[state.stack.length - 1] = fn;
  rerender();
}

window.addEventListener('popstate', e => {
  // Each pushed entry carries its stack depth, so multi-step history.go(-n)
  // jumps (used by the routine exercise picker) unwind correctly too.
  const depth = e.state?.depth || 1;
  state.stack.length = Math.max(1, Math.min(state.stack.length, depth));
  rerender();
});

function back() { history.back(); }

function header({ title, showBack = false, right = '' }) {
  return `
    <header class="topbar">
      ${showBack
        ? `<button class="icon-btn" data-nav="back" aria-label="Back">${icon('back')}</button>`
        : '<span class="topbar-spacer"></span>'}
      <div class="topbar-title">${title}</div>
      <div class="topbar-right">${right}</div>
    </header>`;
}

function wireHeader(root) {
  root.querySelector('[data-nav=back]')?.addEventListener('click', back);
}

// ---------------------------------------------------------------------------
// Data helpers

async function allCategories() {
  const cats = await db.getAll('categories');
  cats.sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.name.localeCompare(b.name));
  return cats;
}

async function allExercises() {
  const ex = await db.getAll('exercises');
  ex.sort((a, b) => a.name.localeCompare(b.name));
  return ex;
}

async function setsForDate(date) {
  const sets = await db.getAllByIndex('sets', 'date', date);
  sets.sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
  return sets;
}

async function setsForExercise(exerciseId) {
  const sets = await db.getAllByIndex('sets', 'exerciseId', exerciseId);
  sets.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.seq ?? 0) - (b.seq ?? 0)));
  return sets;
}

let seqCounter = 0;
function nextSeq() {
  seqCounter = Math.max(seqCounter + 1, Date.now());
  return seqCounter;
}

// ---------------------------------------------------------------------------
// Backup banner + export actions

function backupDue() {
  if (S.autoBackup === 'off') return false;
  if (Date.now() < (S.backupSnoozedUntil || 0)) return false;
  const period = S.autoBackup === 'daily' ? 1 : 7;
  return Date.now() - (S.lastBackupAt || 0) > period * 86_400_000;
}

async function gatherBackupData() {
  const [categories, exercises, sets, routines] = await Promise.all([
    db.getAll('categories'), db.getAll('exercises'), db.getAll('sets'), db.getAll('routines'),
  ]);
  return { categories, exercises, sets, routines };
}

async function doBackupDownload() {
  const data = await gatherBackupData();
  const json = exporter.buildJSONBackup({ ...data, settings: { ...S }, appVersion: APP_VERSION });
  exporter.download(`workout-backup-${exporter.dateStamp()}.json`, json, 'application/json');
  await setSetting('lastBackupAt', Date.now());
  toast('Backup saved to downloads');
}

async function doBackupShare() {
  const data = await gatherBackupData();
  const json = exporter.buildJSONBackup({ ...data, settings: { ...S }, appVersion: APP_VERSION });
  try {
    await exporter.shareFile(`workout-backup-${exporter.dateStamp()}.json`, json);
    await setSetting('lastBackupAt', Date.now());
  } catch (e) {
    if (e && e.name === 'AbortError') return; // user closed the share sheet
    // Sharing refused (e.g. the browser blocked it): don't lose the backup,
    // save it to downloads instead.
    exporter.download(`workout-backup-${exporter.dateStamp()}.json`, json, 'application/json');
    await setSetting('lastBackupAt', Date.now());
    toast(`Couldn't share (${e?.message || 'unknown error'}), saved to downloads instead`);
  }
}

async function doExportCSV() {
  const data = await gatherBackupData();
  const csv = exporter.buildCSV({
    sets: data.sets, exercises: data.exercises, categories: data.categories, unit: getUnit(),
  });
  exporter.download(`workout-export-${exporter.dateStamp()}.csv`, csv, 'text/csv');
  await setSetting('lastBackupAt', Date.now());
  toast('CSV exported');
}

function backupBannerHTML() {
  if (!backupDue()) return '';
  return `
    <div class="banner" id="backup-banner">
      <div class="banner-text"><strong>Backup due.</strong> Save a copy of your workout data.</div>
      <div class="banner-actions">
        <button class="btn btn-small btn-primary" data-backup="save">Save</button>
        ${exporter.canShareFiles() ? '<button class="btn btn-small btn-ghost" data-backup="share">Share…</button>' : ''}
        <button class="btn btn-small btn-ghost" data-backup="later">Later</button>
      </div>
    </div>`;
}

function wireBackupBanner(root) {
  const banner = root.querySelector('#backup-banner');
  if (!banner) return;
  banner.querySelector('[data-backup=save]').onclick = async () => { await doBackupDownload(); banner.remove(); };
  banner.querySelector('[data-backup=share]')?.addEventListener('click', async () => { await doBackupShare(); banner.remove(); });
  banner.querySelector('[data-backup=later]').onclick = async () => {
    await setSetting('backupSnoozedUntil', Date.now() + 86_400_000);
    banner.remove();
  };
}

// ---------------------------------------------------------------------------
// Home screen — the daily workout log

async function renderHome() {
  const [sets, exercises, categories] = await Promise.all([
    setsForDate(state.date), allExercises(), allCategories(),
  ]);
  const exById = new Map(exercises.map(e => [e.id, e]));
  const catById = new Map(categories.map(c => [c.id, c]));

  // group sets by exercise, in first-logged order
  const groups = [];
  const byEx = new Map();
  for (const s of sets) {
    if (!byEx.has(s.exerciseId)) {
      const g = { exercise: exById.get(s.exerciseId), sets: [] };
      byEx.set(s.exerciseId, g);
      groups.push(g);
    }
    byEx.get(s.exerciseId).sets.push(s);
  }

  // PR trophies and Score bars need each exercise's full history. The bar is
  // drawn as of the day on screen: only workouts up to that day count, so the
  // day's own workout is the newest (boldest) tick, compared with the four
  // weeks before it and the bests set by then.
  const prByEx = new Map();
  const barByEx = new Map();
  await Promise.all(groups.map(async g => {
    if (!g.exercise) return;
    const { type, levelKind } = g.exercise;
    const hist = await setsForExercise(g.exercise.id);
    prByEx.set(g.exercise.id, computePRIds(hist, type, levelKind));
    const scores = workoutScores(hist, type, levelKind).filter(p => p.date <= state.date);
    const bar = scoreBar(scores, state.date, RECENT_DAYS);
    if (bar) barByEx.set(g.exercise.id, bar);
  }));

  const groupsHtml = groups.map(g => {
    if (!g.exercise) return '';
    const prIds = prByEx.get(g.exercise.id) || new Set();
    const rows = g.sets.map((s, i) => setRowHTML(s, g.exercise, i, '', prIds.has(s.id))).join('');
    return `
      <div class="exercise-group" data-ex="${g.exercise.id}">
        <div class="wgroup-name">${esc(g.exercise.name)}</div>
        ${barByEx.has(g.exercise.id) ? `<div class="wgroup-bar">${scoreBarHTML(barByEx.get(g.exercise.id))}</div>` : ''}
        ${rows}
      </div>`;
  }).join('');

  // Classes she's officially in, pinned below the day's log for one-tap access.
  const activeCourses = COURSES.filter(c => {
    const p = courseProgress(c.id);
    return p.active && nextDayIndex(c, p.days) !== -1;
  });
  const classCardsHtml = activeCourses.map(c => {
    const prog = courseProgress(c.id);
    const program = programOfCourse(c.id);
    const next = nextDayIndex(c, prog.days);
    const doneCount = Object.keys(prog.days).length;
    const wkN = weekCount(prog.days, todayStr());
    return `
      <div class="list-row course-row class-card" data-gocourse="${c.id}">
        <span class="course-emoji">${c.emoji}</span>
        <div class="row-label">
          <div>${esc(c.name)}<span class="row-sub">${esc(program.name)} · ${esc(c.levelLabel)}</span></div>
          <div class="row-stats">Next up: ${dayLabel(c, next)} — ${esc(c.days[next].title)}</div>
          <div class="row-stats">${wkN} of ${c.daysPerWeek} workouts this week · ${doneCount} of ${c.days.length} total</div>
        </div>
        ${streakBadgeHTML(courseStreak(prog.days, todayStr()))}
        <span class="row-chevron">›</span>
      </div>`;
  }).join('');

  $app().innerHTML = `
    ${header({
      title: 'Workout Log',
      right: `${state.date !== todayStr() ? `<button class="icon-btn" id="today-btn" title="Go to today">${icon('today')}</button>` : ''}
              <button class="icon-btn" id="stats-btn" aria-label="Year stats">${icon('stats')}</button>
              <button class="icon-btn" id="routines-btn" aria-label="Routines">${icon('routines')}</button>
              <button class="icon-btn" id="cal-btn" aria-label="Pick date">${icon('calendar')}</button>
              <button class="icon-btn" id="settings-btn" aria-label="Settings">${icon('settings')}</button>`,
    })}
    <div class="datebar">
      <button class="arrow" data-day="-1" aria-label="Previous day">◀</button>
      <button class="date-btn" id="date-btn">${esc(fmtDateHeading(state.date))}</button>
      <button class="arrow" data-day="1" aria-label="Next day">▶</button>
    </div>
    <main class="content">
      ${backupBannerHTML()}
      ${groupsHtml || `
        <div class="empty-state">
          <p>Workout log is empty.</p>
          <p class="empty-sub">${classCardsHtml
            ? 'Tap your class below to do today’s workout.'
            : 'Press the + button to add an exercise.'}</p>
        </div>`}
      ${classCardsHtml ? `<div class="settings-section">Current class</div>${classCardsHtml}` : ''}
      <div class="fab-space"></div>
    </main>
    <button class="fab" id="fab-add" aria-label="Add exercise">＋</button>`;

  const root = $app();
  wireBackupBanner(root);
  root.querySelectorAll('[data-day]').forEach(b => b.onclick = () => {
    state.date = addDays(state.date, parseInt(b.dataset.day, 10));
    rerender();
  });
  root.querySelector('#date-btn').onclick = openCalendar;
  root.querySelector('#cal-btn').onclick = openCalendar;
  root.querySelector('#today-btn')?.addEventListener('click', () => { state.date = todayStr(); rerender(); });
  root.querySelector('#settings-btn').onclick = () => pushView(renderSettings);
  root.querySelector('#routines-btn').onclick = () => pushView(renderRoutines);
  root.querySelector('#stats-btn').onclick = () => pushView(() => renderYear());
  root.querySelector('#fab-add').onclick = () => pushView(renderExercisePicker);
  root.querySelectorAll('.exercise-group').forEach(card => card.onclick = () => {
    const ex = exById.get(parseInt(card.dataset.ex, 10));
    if (ex) pushView(() => renderExercise(ex.id, 'track'));
  });
  root.querySelectorAll('[data-gocourse]').forEach(card => card.onclick = () => {
    const id = card.dataset.gocourse;
    pushView(() => renderCourse(id));
  });
}

// ---------------------------------------------------------------------------
// Calendar — workout days get a dot, sized by effort. Strength sets count 1
// each; timed sets (cardio, holds) count by duration at ~6 min per
// set-equivalent, so a 30-minute ride shades like a 5-set session. Every
// logged set still counts at least 1 so short holds aren't penalized.

const CAL_SECONDS_PER_SET = 360;

async function openCalendar() {
  const [sets, exercises] = await Promise.all([db.getAll('sets'), db.getAll('exercises')]);
  const timedExIds = new Set(exercises.filter(e => typeUsesTime(e.type)).map(e => e.id));
  const days = new Map(); // date → { score, sets, timedSec }
  for (const s of sets) {
    const d = days.get(s.date) || { score: 0, sets: 0, timedSec: 0 };
    if (timedExIds.has(s.exerciseId) && s.time > 0) {
      d.score += Math.max(1, s.time / CAL_SECONDS_PER_SET);
      d.timedSec += s.time;
    } else {
      d.score += 1;
    }
    d.sets += 1;
    days.set(s.date, d);
  }

  let view = state.date.slice(0, 7); // 'YYYY-MM'
  const { el, close } = openModal('<div id="cal-root"></div>');
  const root = el.querySelector('#cal-root');
  const p = n => String(n).padStart(2, '0');

  const draw = () => {
    const [y, m] = view.split('-').map(Number);
    const startDow = new Date(y, m - 1, 1).getDay();
    const daysInMonth = new Date(y, m, 0).getDate();
    let cells = '';
    for (let i = 0; i < startDow; i++) cells += '<span class="cal-cell"></span>';
    for (let d = 1; d <= daysInMonth; d++) {
      const ds = `${y}-${p(m)}-${p(d)}`;
      const day = days.get(ds);
      const n = day ? day.score : 0;
      // GitHub-style intensity: shade the cell by the day's effort score
      const tier = n === 0 ? 0 : n < 5 ? 1 : n < 10 ? 2 : n < 20 ? 3 : 4;
      const title = day
        ? `${day.sets} set${day.sets === 1 ? '' : 's'}${day.timedSec ? ` · ${Math.round(day.timedSec / 60)} min timed` : ''}`
        : '';
      cells += `
        <button class="cal-cell cal-day${tier ? ` cal-h${tier}` : ''}${ds === state.date ? ' cal-selected' : ''}${ds === todayStr() ? ' cal-today' : ''}"
          data-date="${ds}" ${title ? `title="${title}"` : ''}>
          <span class="cal-num">${d}</span>
        </button>`;
    }
    root.innerHTML = `
      <div class="cal-head">
        <button class="icon-btn" data-cal="-1" aria-label="Previous month">‹</button>
        <span class="cal-title">${MONTHS[m - 1]} ${y}</span>
        <button class="icon-btn" data-cal="1" aria-label="Next month">›</button>
      </div>
      <div class="cal-grid">
        ${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(w => `<span class="cal-cell cal-wd">${w}</span>`).join('')}
        ${cells}
      </div>
      <div class="cal-legend">
        Less
        <span class="cal-swatch cal-h1"></span><span class="cal-swatch cal-h2"></span><span class="cal-swatch cal-h3"></span><span class="cal-swatch cal-h4"></span>
        More
      </div>
      <button class="cal-year-link" id="cal-year">${y} stats ›</button>`;
    root.querySelector('#cal-year').onclick = () => { close(); pushView(() => renderYear(y)); };
    root.querySelectorAll('[data-cal]').forEach(b => b.onclick = () => {
      let ny = y, nm = m + parseInt(b.dataset.cal, 10);
      if (nm === 0) { nm = 12; ny--; }
      if (nm === 13) { nm = 1; ny++; }
      view = `${ny}-${p(nm)}`;
      draw();
    });
    root.querySelectorAll('.cal-day').forEach(b => b.onclick = () => {
      state.date = b.dataset.date;
      close();
      rerender();
    });
  };
  draw();
}

// ---------------------------------------------------------------------------
// Year stats — effort totals for the year so far (see yearstats.js), each
// compared with the same point last year so early January isn't just a page
// of zeros. Past years open as a full year in review.

function fmtCount(n) { return Math.round(n).toLocaleString(); }

function fmtDuration(sec) {
  const min = Math.round(sec / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${fmtCount(h)} h ${m} min` : `${fmtCount(h)} h`;
}

function fmtVolume(kg) {
  const v = kgToDisplay(kg);
  return `${fmtCount(v)} ${getUnit()}`;
}

// "+12 vs 2025", "−3 vs 2025", "same as 2025"; empty when there's nothing to
// compare with (no history last year).
function deltaHTML(now, before, prevYear, hasPrev) {
  if (!hasPrev) return '';
  const d = Math.round(now) - Math.round(before);
  if (d === 0) return `<span class="ys-delta">same as ${prevYear}</span>`;
  return `<span class="ys-delta ${d > 0 ? 'ys-up' : 'ys-down'}">${d > 0 ? '▲' : '▼'} ${fmtCount(Math.abs(d))} vs ${prevYear}</span>`;
}

async function renderYear(year) {
  const today = todayStr();
  const thisYear = Number(today.slice(0, 4));
  year = year || thisYear;
  const [sets, exercises] = await Promise.all([db.getAll('sets'), allExercises()]);
  const exById = new Map(exercises.map(e => [e.id, e]));
  const prIds = allPRIds(sets, exercises);
  const isCurrent = year === thisYear;
  const through = isCurrent ? today : `${year}-12-31`;
  const ys = yearStats({ sets, exercises, prIds, year, through });
  const prevThrough = isCurrent ? sameDayYearBefore(through) : `${year - 1}-12-31`;
  const prev = yearStats({ sets, exercises, prIds, year: year - 1, through: prevThrough });
  const prevFull = isCurrent ? yearStats({ sets, exercises, prIds, year: year - 1 }) : prev;
  const hasPrev = prevFull.sets > 0;
  const years = yearsWithData(sets, thisYear).filter(y => y <= thisYear);

  const tile = (label, value, sub, delta) => `
    <div class="ys-tile">
      <div class="ys-value">${value}</div>
      <div class="ys-label">${label}${sub ? ` <span class="ys-sub">${sub}</span>` : ''}</div>
      ${delta}
    </div>`;
  const tiles = [
    tile('Workouts', fmtCount(ys.workouts), '', deltaHTML(ys.workouts, prev.workouts, year - 1, hasPrev)),
    tile('Sets', fmtCount(ys.sets), '', deltaHTML(ys.sets, prev.sets, year - 1, hasPrev)),
    tile('PRs 🏆', fmtCount(ys.prs), '', deltaHTML(ys.prs, prev.prs, year - 1, hasPrev)),
    tile('Weeks trained', fmtCount(ys.weeksTrained), `of ${ys.weeksElapsed}`,
      deltaHTML(ys.weeksTrained, prev.weeksTrained, year - 1, hasPrev)),
  ].join('');

  // Detail rows: only the ones this year's training actually has.
  const rows = [];
  const row = (label, value, note = '') => rows.push(`
    <div class="setting-row ys-row"><span>${label}${note ? `<span class="row-sub">${note}</span>` : ''}</span><span class="ys-row-val">${value}</span></div>`);
  const perWeek = ys.workouts / Math.max(1, ys.weeksElapsed);
  row('Workouts per week', ys.workouts ? fmtNum(perWeek, 1) : '0');
  row('Longest streak', `${ys.longestStreak} week${ys.longestStreak === 1 ? '' : 's'}`, 'weeks in a row with a workout');
  if (isCurrent) row('Current streak', `${ys.currentStreak} week${ys.currentStreak === 1 ? '' : 's'}`);
  if (ys.volumeKg > 0) row('Weight lifted', fmtVolume(ys.volumeKg), 'weight × reps, every set');
  if (ys.reps > 0) row('Reps', fmtCount(ys.reps));
  if (ys.timedSec > 0) {
    const [, e, m, h] = ys.intensitySec;
    const split = e + m + h > 0
      ? [[h, 'hard'], [m, 'medium'], [e, 'easy']].filter(([v]) => v > 0).map(([v, l]) => `${fmtDuration(v)} ${l}`).join(' · ')
      : '';
    row('Cardio &amp; timed', fmtDuration(ys.timedSec), split);
  }
  if (ys.distanceM > 0) row('Distance', `${fmtNum(mToDisplayDist(ys.distanceM), 1)} ${distUnitLabel()}`);

  // Workouts per month: one bar each, last year's month as a thin marker.
  const maxMonth = Math.max(1, ...ys.months, ...(hasPrev ? prevFull.months : []));
  const curMonth = isCurrent ? Number(today.slice(5, 7)) : 12;
  const monthCols = ys.months.map((n, i) => {
    const future = i + 1 > curMonth;
    const p = prevFull.months[i];
    const label = `${MONTHS[i]}: ${n} workout${n === 1 ? '' : 's'}${hasPrev ? ` (${year - 1}: ${p})` : ''}`;
    return `
      <div class="ys-mcol${future ? ' ys-future' : ''}" title="${label}" aria-label="${label}">
        <div class="ys-mplot">
          ${n ? `<div class="ys-mbar" style="height:${(n / maxMonth) * 100}%"></div>` : ''}
          ${hasPrev && p ? `<div class="ys-mprev" style="bottom:${(p / maxMonth) * 100}%"></div>` : ''}
        </div>
        <div class="ys-mname">${MONTHS[i][0]}</div>
        <div class="ys-mnum">${future ? '' : n}</div>
      </div>`;
  }).join('');

  const top = ys.top.filter(t => exById.has(t.exerciseId)).slice(0, 5).map(t => `
    <div class="list-row" data-goex="${t.exerciseId}">
      <div class="row-label">
        <div>${esc(exById.get(t.exerciseId).name)}</div>
        <div class="row-stats">${t.days} workout${t.days === 1 ? '' : 's'} · ${fmtCount(t.sets)} set${t.sets === 1 ? '' : 's'}</div>
      </div>
      <span class="row-chevron">›</span>
    </div>`).join('');

  // In January the year that just ended is the interesting one: point at it.
  const lastYearCard = isCurrent && today.slice(5, 7) === '01' && hasPrev ? `
    <button class="ys-review" data-year="${year - 1}">
      <span>Your ${year - 1} in review ›</span>
      <span class="ys-review-sub">${fmtCount(prevFull.workouts)} workouts · ${fmtCount(prevFull.sets)} sets · ${fmtCount(prevFull.prs)} PRs</span>
    </button>` : '';

  const compareNote = !hasPrev ? ''
    : isCurrent ? `Compared with ${year - 1} through ${MONTHS[Number(through.slice(5, 7)) - 1].slice(0, 3)} ${Number(through.slice(8))}.`
    : `Compared with all of ${year - 1}.`;

  $app().innerHTML = `
    ${header({ title: isCurrent ? `${year} so far` : `${year} in review`, showBack: true })}
    <main class="content settings ys">
      ${years.length > 1 ? `
        <div class="ys-years">
          ${years.map(y => `<button class="chip${y === year ? ' chip-active' : ''}" data-year="${y}">${y}</button>`).join('')}
        </div>` : ''}
      ${lastYearCard}
      <div class="ys-tiles">${tiles}</div>
      ${compareNote ? `<p class="setting-note">${compareNote}</p>` : ''}
      <div class="settings-section">Effort</div>
      ${rows.join('')}
      <div class="settings-section">Workouts by month</div>
      <div class="ys-months">${monthCols}</div>
      ${hasPrev ? `<p class="setting-note"><span class="ys-key-bar"></span> ${year} <span class="ys-key-prev"></span> ${year - 1}</p>` : ''}
      ${top ? `<div class="settings-section">Most trained</div>${top}` : ''}
    </main>`;

  const root = $app();
  wireHeader(root);
  root.querySelectorAll('[data-year]').forEach(b => b.onclick = () => {
    const y = Number(b.dataset.year);
    replaceView(() => renderYear(y));
  });
  root.querySelectorAll('[data-goex]').forEach(r => r.onclick = () => {
    const id = Number(r.dataset.goex);
    pushView(() => renderExercise(id, 'track'));
  });
}

// ---------------------------------------------------------------------------
// Exercise picker

// Per-exercise usage: distinct workout days + most recent date, plus the
// Score bar (see scoreBar in records.js) for exercises done in the last
// RECENT_DAYS — the green and orange ones.
const RECENT_DAYS = 28;
async function exerciseStatsMap(exercises = []) {
  const sets = await db.getAll('sets');
  const map = new Map();
  for (const s of sets) {
    let st = map.get(s.exerciseId);
    if (!st) map.set(s.exerciseId, st = { days: new Set(), last: '', sets: [] });
    st.days.add(s.date);
    st.sets.push(s);
    if (s.date > st.last) st.last = s.date;
  }
  const today = todayStr();
  for (const ex of exercises) {
    const st = map.get(ex.id);
    if (!st || st.last < addDays(today, -RECENT_DAYS)) continue;
    st.sets.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.seq ?? 0) - (b.seq ?? 0)));
    st.bar = scoreBar(workoutScores(st.sets, ex.type, ex.levelKind), today, RECENT_DAYS);
  }
  return map;
}

// Bar spanning half the all-time best Score (see scoreBar). Green shading by
// score rank among recent workouts: solid up to the 3rd best, medium up to the
// 2nd best, light up to the best. One tick per recent workout (newest darkest,
// tallest and thickest; older ones shrink and fade), a blue ▼ for the 12-month
// best and a red ▲ for all time. When the window has slid down to show a low
// recent workout, the all-time best becomes a red ▶ past the right end (and an
// off-chart 12-month best is left out).
function scoreBarHTML(bar) {
  const clamp = v => Math.min(100, Math.max(0, v));
  const pct = v => `${clamp(v).toFixed(1)}%`;
  const [p3, p2, p1] = bar.layers.map(clamp);
  const seg = (from, to, cls) => to > from
    ? `<div class="${cls}" style="left:${from.toFixed(1)}%;width:${(to - from).toFixed(1)}%"></div>` : '';
  const ticks = bar.ticks.map(t => {
    const fresh = 1 - Math.min(1, t.ageDays / RECENT_DAYS);
    const style = `left:${pct(t.pos)};opacity:${(0.2 + 0.8 * fresh ** 1.5).toFixed(2)};` +
      `height:${(5 + 11 * fresh).toFixed(1)}px${fresh > 0.9 ? ';width:3px' : ''}`;
    return `<span class="sb-tick" style="${style}"></span>`;
  }).join('');
  const year = bar.year.off ? '' : `<span class="sb-year" style="left:${pct(bar.year.pos)}"></span>`;
  const all = bar.all.off ? '<span class="sb-all-off"></span>' : `<span class="sb-all" style="left:${pct(bar.all.pos)}"></span>`;
  const title = `Green: top 3 workouts of the last 4 weeks (lightest = best) · ticks: recent workouts (darker = newer)` +
    (bar.year.off ? '' : ` · ▼ 12-month best (${bar.year.date})`) +
    (bar.all.off ? ` · ▶ all-time best (${bar.all.date}) is off the chart` : ` · ▲ all-time best (${bar.all.date})`);
  return `
    <div class="score-bar" title="${esc(title)}">
      <div class="sb-track">${seg(0, p3, 'sb-seg sb-seg-3')}${seg(p3, p2, 'sb-seg sb-seg-2')}${seg(p2, p1, 'sb-seg sb-seg-1')}</div>
      ${ticks}
      ${year}
      ${all}
    </div>`;
}

function recencyInfo(last) {
  const d = Math.max(0, Math.round((Date.parse(todayStr()) - Date.parse(last)) / 86_400_000));
  const label =
    d === 0 ? 'today' :
    d === 1 ? 'yesterday' :
    d < 14 ? `${d} days ago` :
    d < 60 ? `${Math.round(d / 7)} weeks ago` :
    d < 700 ? `${Math.round(d / 30)} months ago` :
    `${(d / 365).toFixed(1)} years ago`;
  const cls = d <= 7 ? 'rec-fresh' : d <= 28 ? 'rec-mid' : 'rec-old';
  return { label, cls };
}

const EX_SORTS = [['az', 'A–Z'], ['recent', 'Recent'], ['most', 'Most used']];

function sortExercises(list, stats, mode) {
  const cmp = {
    az: (a, b) => a.name.localeCompare(b.name),
    recent: (a, b) =>
      (stats.get(b.id)?.last || '').localeCompare(stats.get(a.id)?.last || '') ||
      a.name.localeCompare(b.name),
    most: (a, b) =>
      (stats.get(b.id)?.days.size || 0) - (stats.get(a.id)?.days.size || 0) ||
      a.name.localeCompare(b.name),
  };
  return [...list].sort(cmp[mode] || cmp.az);
}

function sortChipsHTML() {
  return `<div class="chip-row sort-row">
    ${EX_SORTS.map(([id, label]) =>
      `<button class="chip ${S.exSort === id ? 'chip-active' : ''}" data-sort="${id}">${label}</button>`).join('')}
  </div>`;
}

function wireSortChips(root) {
  root.querySelectorAll('[data-sort]').forEach(b => b.onclick = async () => {
    await setSetting('exSort', b.dataset.sort);
    rerender();
  });
}

function exerciseRowHTML(e, st, hidden = false) {
  let stats;
  if (st) {
    const r = recencyInfo(st.last);
    stats = `<span class="rec-dot ${r.cls}"></span>${st.days.size} workout${st.days.size === 1 ? '' : 's'} · ${r.label}`;
  } else {
    stats = '<span class="row-stats-empty">No workouts yet</span>';
  }
  return `
    <div class="list-row picker-row" data-ex="${e.id}" data-name="${esc(e.name.toLowerCase())}"${hidden ? ' style="display:none"' : ''}>
      <div class="row-label">
        <div>${esc(e.name)}</div>
        <div class="row-stats">${stats}</div>
        ${st?.bar ? scoreBarHTML(st.bar) : ''}
      </div>
      <button class="icon-btn" data-edit="${e.id}" aria-label="Edit ${esc(e.name)}">⋮</button>
    </div>`;
}

// FitNotes flow: + → category list → exercise list. Searching from the
// category screen searches all exercises directly.
async function renderExercisePicker() {
  const [categories, exercises] = await Promise.all([allCategories(), allExercises()]);
  const stats = await exerciseStatsMap(exercises);
  const counts = new Map();
  for (const e of exercises) counts.set(e.categoryId, (counts.get(e.categoryId) || 0) + 1);

  const catRows = categories.map(c => `
    <div class="list-row" data-cat="${c.id}">
      <span class="row-label">${esc(c.name)}</span>
      <span class="row-sub">${counts.get(c.id) || 0}</span>
      <span class="row-chevron">›</span>
    </div>`).join('');

  const exRows = sortExercises(exercises, stats, S.exSort)
    .map(e => exerciseRowHTML(e, stats.get(e.id), true)).join('');

  $app().innerHTML = `
    ${header({
      title: 'Select Category', showBack: true,
      right: `<button class="icon-btn" id="new-ex" title="New exercise">${icon('plus')}</button>
              <button class="icon-btn" id="cat-btn" title="Manage categories">${icon('pencil')}</button>`,
    })}
    <main class="content">
      <input type="search" id="ex-search" class="search-input" placeholder="Search all exercises…" autocomplete="off">
      <div id="cat-list">${catRows}</div>
      <div id="search-list">${exRows}</div>
    </main>`;

  const root = $app();
  wireHeader(root);
  root.querySelector('#cat-btn').onclick = () => pushView(renderCategories);
  root.querySelector('#new-ex').onclick = () => exerciseEditor(null);
  root.querySelectorAll('[data-cat]').forEach(row => row.onclick = () => {
    const id = parseInt(row.dataset.cat, 10);
    pushView(() => renderCategoryExercises(id));
  });
  wireExerciseRows(root);
  const search = root.querySelector('#ex-search');
  const catList = root.querySelector('#cat-list');
  search.oninput = () => {
    const q = search.value.trim().toLowerCase();
    catList.style.display = q ? 'none' : '';
    root.querySelectorAll('.picker-row').forEach(row => {
      row.style.display = q && row.dataset.name.includes(q) ? '' : 'none';
    });
  };
}

async function renderCategoryExercises(categoryId) {
  const cat = await db.get('categories', categoryId);
  if (!cat) { back(); return; }
  const exercises = await db.getAllByIndex('exercises', 'categoryId', categoryId);
  const stats = await exerciseStatsMap(exercises);
  const sorted = sortExercises(exercises, stats, S.exSort);

  $app().innerHTML = `
    ${header({
      title: esc(cat.name), showBack: true,
      right: `<button class="icon-btn" id="new-ex" title="New exercise">${icon('plus')}</button>`,
    })}
    <main class="content">
      ${sortChipsHTML()}
      ${sorted.map(e => exerciseRowHTML(e, stats.get(e.id))).join('') ||
        '<div class="empty-state"><p>No exercises in this category.</p></div>'}
    </main>`;

  const root = $app();
  wireHeader(root);
  wireSortChips(root);
  root.querySelector('#new-ex').onclick = () => exerciseEditor(null, categoryId);
  wireExerciseRows(root);
}

function wireExerciseRows(root) {
  root.querySelectorAll('.picker-row').forEach(row => {
    row.addEventListener('click', async e => {
      if (e.target.closest('[data-edit]')) return;
      const id = parseInt(row.dataset.ex, 10);
      if (state.pickFor) {
        // picking an exercise for a routine: add it, then unwind back to the
        // routine screen however deep into the picker we are
        const { routineId, depth } = state.pickFor;
        state.pickFor = null;
        const routine = await db.get('routines', routineId);
        if (routine) {
          const items = routineItems(routine);
          if (!items.some(it => it.exerciseId === id)) {
            items.push({ exerciseId: id, sets: DEFAULT_SETS });
            routine.items = items;
            delete routine.exerciseIds;
            await db.put('routines', routine);
          }
          toast('Added to routine');
        }
        history.go(-(state.stack.length - depth));
        return;
      }
      pushView(() => renderExercise(id, 'track'));
    });
  });
  root.querySelectorAll('[data-edit]').forEach(btn => btn.onclick = async () => {
    const ex = await db.get('exercises', parseInt(btn.dataset.edit, 10));
    if (ex) exerciseEditor(ex);
  });
}

async function exerciseEditor(existing, defaultCategoryId) {
  const categories = await allCategories();
  const selectedCat = existing?.categoryId ?? defaultCategoryId;
  const { el, close } = openModal(`
    <h3>${existing ? 'Edit Exercise' : 'New Exercise'}</h3>
    <label class="field-label">Name
      <input type="text" id="exe-name" class="text-input" value="${esc(existing?.name || '')}" autocomplete="off">
    </label>
    <label class="field-label">Category
      <select id="exe-cat" class="text-input">
        ${categories.map(c => `<option value="${c.id}" ${selectedCat === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
      </select>
    </label>
    <label class="field-label">Type
      <select id="exe-type" class="text-input">
        <option value="weight_reps" ${(!existing || existing.type === 'weight_reps') ? 'selected' : ''}>Weight × Reps</option>
        <option value="distance_time" ${existing?.type === 'distance_time' ? 'selected' : ''}>Distance / Time</option>
        <option value="level_reps" ${existing?.type === 'level_reps' ? 'selected' : ''}>Set/Level × Reps (bodyweight, bands)</option>
        <option value="level_time" ${existing?.type === 'level_time' ? 'selected' : ''}>Level / Time (machine resistance)</option>
        <option value="level_distance" ${existing?.type === 'level_distance' ? 'selected' : ''}>Level / Distance (machine resistance)</option>
        <option value="intensity_time" ${existing?.type === 'intensity_time' ? 'selected' : ''}>Intensity / Time (easy, medium, hard)</option>
      </select>
    </label>
    ${existing?.type === 'intensity_time' ? `
      <button class="btn btn-ghost btn-block" data-act="resort">Sort history into easy / medium / hard…</button>` : ''}
    <label class="field-label" id="exe-lvlkind-wrap" ${typeUsesLevel(existing?.type) ? '' : 'hidden'}>Level means
      <select id="exe-lvlkind" class="text-input">
        <option value="set" ${existing?.levelKind !== 'resistance' ? 'selected' : ''}>Set number (1st set, 2nd set…)</option>
        <option value="resistance" ${existing?.levelKind === 'resistance' ? 'selected' : ''}>Resistance level (band, machine)</option>
      </select>
    </label>
    <label class="field-label">Notes (setup, seat height, band color…)
      <textarea id="exe-notes" class="text-input notes-input" rows="3">${esc(existing?.notes || '')}</textarea>
    </label>
    <div class="modal-actions">
      ${existing ? '<button class="btn btn-danger" data-act="delete">Delete</button>' : ''}
      <span class="flex-spacer"></span>
      <button class="btn btn-ghost" data-act="cancel">Cancel</button>
      <button class="btn btn-primary" data-act="save">Save</button>
    </div>`);
  el.querySelector('[data-act=cancel]').onclick = close;
  el.querySelector('[data-act=resort]')?.addEventListener('click', async () => {
    close();
    await offerIntensityConversion(existing, { force: true });
    rerender();
  });
  el.querySelector('#exe-type').onchange = () => {
    el.querySelector('#exe-lvlkind-wrap').hidden = !typeUsesLevel(el.querySelector('#exe-type').value);
  };
  el.querySelector('[data-act=save]').onclick = async () => {
    const name = el.querySelector('#exe-name').value.trim();
    if (!name) { toast('Name is required'); return; }
    const type = el.querySelector('#exe-type').value;
    const rec = {
      ...(existing || {}),
      name,
      nameLower: name.toLowerCase(),
      categoryId: parseInt(el.querySelector('#exe-cat').value, 10),
      type,
      notes: el.querySelector('#exe-notes').value.trim(),
    };
    if (typeUsesLevel(type)) {
      rec.levelKind = el.querySelector('#exe-lvlkind').value;
      rec.levelFrom = rec.levelFrom || DEFAULT_LEVEL_SOURCE[type];
    }
    // Leaving a level type for Intensity / Time: remember how its levels
    // reach FitNotes, so exports and imports still read them.
    if (type === 'intensity_time' && existing && typeUsesLevel(existing.type)) {
      rec.levelFrom = rec.levelFrom || DEFAULT_LEVEL_SOURCE[existing.type];
    }
    try {
      rec.id = await db.put('exercises', rec);
    } catch {
      toast('An exercise with that name already exists');
      return;
    }
    close();
    if (type === 'intensity_time' && existing && existing.type !== 'intensity_time') {
      await offerIntensityConversion(rec);
    } else if (type === 'level_distance' && existing && existing.type !== 'level_distance' && typeUsesLevel(existing.type)) {
      await offerDistanceConversion(rec);
    } else if (typeUsesLevel(type) && existing && !typeUsesLevel(existing.type)) {
      await offerLevelConversion(rec);
    } else if (type === 'level_time') {
      await offerTimeRecovery(rec);
    }
    rerender();
  };
  el.querySelector('[data-act=delete]')?.addEventListener('click', async () => {
    const sets = await setsForExercise(existing.id);
    const ok = await confirmDialog({
      title: `Delete ${existing.name}?`,
      body: sets.length
        ? `This will permanently delete the exercise and its ${sets.length} logged set${sets.length === 1 ? '' : 's'}.`
        : 'This will permanently delete the exercise.',
      okLabel: 'Delete', danger: true,
    });
    if (!ok) return;
    await db.bulkDelete('sets', sets.map(s => s.id));
    await db.del('exercises', existing.id);
    close();
    rerender();
  });
}

// One-time migration of proxy-encoded history. When an exercise switches to a
// level type, its old sets still hold the level in the weight or distance
// field ("1 lbs" = set 1, "8 m" = resistance 8 — the FitNotes workaround).
// The chosen source is saved as ex.levelFrom, so every future FitNotes
// import converts matching rows automatically (see applyImport).
async function offerLevelConversion(ex) {
  const sets = await setsForExercise(ex.id);
  const candidates = sets.filter(s => !(s.level > 0) && (s.weight > 0 || s.distance > 0));
  if (!candidates.length) return;

  const hasWeight = candidates.some(s => s.weight > 0);
  // Level/time sets with a weight and reps but no time were logged as
  // "weight = level, reps = minutes" (stationary bike style).
  const bikeStyle = ex.type === 'level_time'
    && candidates.every(s => s.weight > 0 && s.reps > 0 && !(s.time > 0));
  const defaultSource = bikeStyle ? (isMetric() ? 'weight_kg_time_reps' : 'weight_lbs_time_reps')
    : hasWeight ? 'weight_lbs' : 'distance_m';

  const preview = source => {
    const levels = candidates.map(s => levelFromSet(source, s));
    const uniq = [...new Set(levels)].sort((a, b) => a - b);
    const noun = levelNoun(ex).toLowerCase();
    const rough = candidates.filter((s, i) => Math.abs(rawProxyValue(source, s) - levels[i]) > 0.01).length;
    const range = xs => (xs.length === 1 ? `${xs[0]}` : `${xs[0]}–${xs[xs.length - 1]}`);
    let times = '';
    if (LEVEL_SOURCES[source].timeFrom) {
      const t = candidates.map(s => convertToLevel(source, s).time || 0).sort((a, b) => a - b);
      times = `, time ${timeToString(t[0])}–${timeToString(t[t.length - 1])}`;
    }
    return `${candidates.length} set${candidates.length === 1 ? '' : 's'} → ${noun} ${range(uniq)}${times}`
      + (rough ? ` · ⚠ ${rough} value${rough === 1 ? '' : 's'} not a whole number (will be rounded)` : '');
  };

  await new Promise(resolve => {
    const { el, close } = openModal(`
      <h3>Convert existing sets?</h3>
      <p class="modal-body">${candidates.length} logged set${candidates.length === 1 ? '' : 's'} of
        <strong>${esc(ex.name)}</strong> used weight/distance as a stand-in for the
        ${esc(levelNoun(ex).toLowerCase())} number. Convert them so history, records and graphs line up.</p>
      <label class="field-label">The ${esc(levelNoun(ex).toLowerCase())} number was logged as
        <select id="lvl-src" class="text-input">
          ${levelSourcesFor(ex.type).map(([id, src]) =>
            `<option value="${id}" ${id === defaultSource ? 'selected' : ''}>${src.label}</option>`).join('')}
        </select>
      </label>
      <p class="modal-body" id="lvl-preview">${esc(preview(defaultSource))}</p>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-act="skip">Not now</button>
        <button class="btn btn-primary" data-act="convert">Convert</button>
      </div>`);
    const sel = el.querySelector('#lvl-src');
    sel.onchange = () => { el.querySelector('#lvl-preview').textContent = preview(sel.value); };
    el.querySelector('[data-act=skip]').onclick = () => { close(); resolve(); };
    el.querySelector('[data-act=convert]').onclick = async () => {
      const source = sel.value;
      await db.bulkPut('sets', candidates.map(s => convertToLevel(source, s)));
      await db.put('exercises', { ...ex, levelFrom: source });
      close();
      toast(`Converted ${candidates.length} sets — future imports convert automatically`);
      resolve();
    };
  });
}

// Sorting an exercise's history into easy / medium / hard when it becomes
// Intensity / Time (or again later, from the exercise editor). The user picks
// which number says how hard a set was (level, weight, speed…) and two
// thresholds. Nothing is thrown away: the original numbers stay on each set,
// so a re-sort with other thresholds, or switching the type back, still
// works. The rule is saved on the exercise (intensityFrom) so every future
// FitNotes import is sorted the same way.
async function offerIntensityConversion(ex, { force = false } = {}) {
  const sets = await setsForExercise(ex.id);
  const fmtV = v => fmtNum(v, v >= 10 ? 0 : 1);
  const has = src => sets.some(s => sourceValue({ source: src }, s, ex.levelFrom) > 0);
  const sources = Object.keys(INTENSITY_SOURCES).filter(has);
  if (!sources.length) {
    if (force) toast('No logged numbers to sort by');
    return;
  }
  const prefer = [
    'level', isMetric() ? 'weight_kg' : 'weight_lbs', isMetric() ? 'speed_kmh' : 'speed_mph',
    isMetric() ? 'distance_km' : 'distance_mi', 'reps',
  ];
  const saved = ex.intensityFrom;
  let source = saved && sources.includes(saved.source) ? saved.source : prefer.find(p => sources.includes(p)) || sources[0];
  const valuesFor = src => sets.map(s => sourceValue({ source: src }, s, ex.levelFrom));
  let th = saved && saved.source === source ? { medium: saved.medium, hard: saved.hard } : suggestThresholds(valuesFor(source));
  // Bike style: the minutes were logged as Reps and there's no time.
  const repsNoTime = sets.filter(s => s.reps > 0 && !(s.time > 0)).length;
  let timeFromReps = saved ? !!saved.timeFromReps : repsNoTime > 0 && sets.every(s => !(s.time > 0));

  await new Promise(resolve => {
    const { el, close } = openModal(`
      <h3>Sort history into easy / medium / hard?</h3>
      <p class="modal-body">Pick the number that says how hard each logged set of <strong>${esc(ex.name)}</strong> was, and where medium and hard start. Each set keeps its original numbers, so you can re-sort with other thresholds any time (⋮ → Edit).</p>
      <label class="field-label">Sort by
        <select id="int-src" class="text-input">
          ${sources.map(id => `<option value="${id}" ${id === source ? 'selected' : ''}>${esc(INTENSITY_SOURCES[id].label)}</option>`).join('')}
        </select>
      </label>
      <div class="int-thresholds">
        <label class="field-label">Medium from
          <input type="number" inputmode="decimal" step="any" min="0" id="int-med" class="text-input">
        </label>
        <label class="field-label">Hard from
          <input type="number" inputmode="decimal" step="any" min="0" id="int-hard" class="text-input">
        </label>
      </div>
      ${repsNoTime ? `
        <label class="check-row"><input type="checkbox" id="int-reps-time" ${timeFromReps ? 'checked' : ''}>
          Time was logged as Reps (minutes) on ${repsNoTime} set${repsNoTime === 1 ? '' : 's'} with no time</label>` : ''}
      <div class="int-preview" id="int-preview"></div>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-act="skip">Not now</button>
        <button class="btn btn-primary" data-act="convert">Sort</button>
      </div>`);
    const srcSel = el.querySelector('#int-src');
    const medIn = el.querySelector('#int-med');
    const hardIn = el.querySelector('#int-hard');
    const okBtn = el.querySelector('[data-act=convert]');
    const rule = () => ({ source, medium: th.medium, hard: th.hard, timeFromReps });
    const fillInputs = () => { medIn.value = fmtV(th.medium); hardIn.value = fmtV(th.hard); };
    const draw = () => {
      const unit = INTENSITY_SOURCES[source].unit;
      const p = previewConversion(rule(), sets, ex.levelFrom);
      const valid = th.medium > 0 && th.hard > th.medium;
      okBtn.disabled = !valid;
      const range = b => (b.count ? (b.min === b.max ? fmtV(b.min) : `${fmtV(b.min)}–${fmtV(b.max)}`) + (unit ? ` ${unit}` : '') : '');
      el.querySelector('#int-preview').innerHTML = (valid ? p.buckets.map(b => `
        <div class="int-row"><span class="int-badge int-${b.id}">${b.label}</span>
          <span>${b.count} set${b.count === 1 ? '' : 's'}</span><span class="int-range">${esc(range(b))}</span></div>`).join('')
        : '<p class="modal-body">Hard has to start above medium.</p>')
        + (p.noValue ? `<p class="modal-body">${p.noValue} set${p.noValue === 1 ? ' has' : 's have'} no ${esc(INTENSITY_SOURCES[source].label.toLowerCase())} and ${p.noValue === 1 ? 'keeps its' : 'keep their'} intensity as is.</p>` : '')
        + (valid && p.noTime ? `<p class="modal-body">⚠ ${p.noTime} sorted set${p.noTime === 1 ? ' has' : 's have'} no time, so ${p.noTime === 1 ? 'it scores' : 'they score'} 0 until you add one.</p>` : '');
    };
    srcSel.onchange = () => {
      source = srcSel.value;
      th = suggestThresholds(valuesFor(source));
      fillInputs();
      draw();
    };
    medIn.oninput = () => { th.medium = parseFloat(medIn.value) || 0; draw(); };
    hardIn.oninput = () => { th.hard = parseFloat(hardIn.value) || 0; draw(); };
    const repsTime = el.querySelector('#int-reps-time');
    if (repsTime) repsTime.onchange = () => { timeFromReps = repsTime.checked; draw(); };
    fillInputs();
    draw();
    el.querySelector('[data-act=skip]').onclick = () => { close(); resolve(); };
    okBtn.onclick = async () => {
      const r = rule();
      const changed = [];
      for (const s of sets) {
        const c = convertToIntensity(r, s, ex.levelFrom);
        if (c !== s) changed.push(c);
      }
      await db.bulkPut('sets', changed);
      await db.put('exercises', { ...ex, intensityFrom: r });
      close();
      toast(`Sorted ${changed.length} set${changed.length === 1 ? '' : 's'} — future imports sort the same way`);
      resolve();
    };
  });
}

// Repair for Level/Time sets converted before the "time logged as Reps"
// option existed: the level came across from Weight correctly, but the
// minutes were left in Reps, which Level/Time doesn't show. Move them to Time.
async function offerTimeRecovery(ex) {
  const sets = (await setsForExercise(ex.id)).filter(hasStrandedRepsTime)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.seq ?? 0) - (a.seq ?? 0)));
  if (!sets.length) return;
  // Reps numbers that would make an implausibly long session are probably
  // not minutes (a real rep count, a typo, a set from another exercise), so
  // they start unticked and flagged for the user to look at.
  const LONG_SEC = 90 * 60;
  const picked = new Set(sets.filter(s => recoverRepsTime(s, 60).time <= LONG_SEC).map(s => s.id));
  await new Promise(resolve => {
    const { el, close } = openModal(`
      <h3>Recover missing times?</h3>
      <p class="modal-body">${sets.length} set${sets.length === 1 ? '' : 's'} of <strong>${esc(ex.name)}</strong> have no time but still have a number in Reps, as if logged as weight = level and reps = time. This moves the Reps number into Time; the level is already right.
Untick any set that wasn't logged that way. Unticked sets are left as they are.</p>
      <label class="field-label">The Reps number was
        <select id="rec-unit" class="text-input">
          <option value="60" selected>Minutes</option>
          <option value="1">Seconds</option>
        </select>
      </label>
      <div class="rec-list" id="rec-list"></div>
      <p class="modal-body" id="rec-summary"></p>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-act="skip">Not now</button>
        <button class="btn btn-primary" data-act="fix">Recover</button>
      </div>`);
    const sel = el.querySelector('#rec-unit');
    const list = el.querySelector('#rec-list');
    const fixBtn = el.querySelector('[data-act=fix]');
    const per = () => Number(sel.value);
    const draw = () => {
      list.innerHTML = sets.map(s => {
        const t = recoverRepsTime(s, per()).time;
        const long = t > LONG_SEC;
        return `<label class="rec-row${long ? ' rec-long' : ''}">
          <input type="checkbox" data-id="${s.id}" ${picked.has(s.id) ? 'checked' : ''}>
          <span class="rec-date">${esc(s.date)}</span>
          <span>Level ${s.level} · ${s.reps} reps → ${timeToString(t)}${long ? ' ⚠' : ''}</span>
        </label>`;
      }).join('');
      list.querySelectorAll('input').forEach(cb => cb.onchange = () => {
        const id = Number(cb.dataset.id);
        if (cb.checked) picked.add(id); else picked.delete(id);
        summarize();
      });
      summarize();
    };
    const summarize = () => {
      const flagged = sets.filter(s => recoverRepsTime(s, per()).time > LONG_SEC).length;
      el.querySelector('#rec-summary').textContent = `${picked.size} of ${sets.length} selected`
        + (flagged ? ` · ⚠ ${flagged} would be over 90 min and ${flagged === 1 ? 'starts' : 'start'} unticked` : '');
      fixBtn.disabled = !picked.size;
    };
    sel.onchange = draw;
    draw();
    el.querySelector('[data-act=skip]').onclick = () => { close(); resolve(); };
    fixBtn.onclick = async () => {
      const chosen = sets.filter(s => picked.has(s.id));
      if (!chosen.length) return;
      await db.bulkPut('sets', chosen.map(s => recoverRepsTime(s, per())));
      // Future FitNotes imports of this exercise use the matching rule.
      if (per() === 60) {
        const levelFrom = ex.levelFrom === 'weight_kg' ? 'weight_kg_time_reps' : 'weight_lbs_time_reps';
        await db.put('exercises', { ...ex, levelFrom });
      }
      close();
      toast(`Recovered times on ${chosen.length} set${chosen.length === 1 ? '' : 's'}`);
      resolve();
    };
  });
}

// Switching a level exercise to Level / Distance whose history kept the
// distance or time in Reps (stationary bike: reps were tenths of a mile at
// first, later minutes). The user picks the date the habit changed and the
// average speed used to estimate distance for the minutes-only sets.
const DEFAULT_MI_PER_MIN = 0.26;

async function offerDistanceConversion(ex) {
  const sets = (await setsForExercise(ex.id)).filter(needsDistance);
  if (!sets.length) return;
  const unit = distUnitLabel();
  const fmtDist = m => `${fmtNum(mToDisplayDist(m))} ${unit}`;
  const fmtSpeed = mPerMin => fmtNum(mToDisplayDist(mPerMin), 2);
  let cutoff = biggestGapCutoff(sets) || '';
  const fitted = () => fitMetersPerMin(sets, cutoff);
  let speedFromData = fitted();
  let metersPerMin = speedFromData || DEFAULT_MI_PER_MIN * 1609.344;
  let speedTouched = false;

  await new Promise(resolve => {
    const { el, close } = openModal(`
      <h3>Convert to distance?</h3>
      <p class="modal-body">${sets.length} set${sets.length === 1 ? '' : 's'} of <strong>${esc(ex.name)}</strong> have no distance but have a number in Reps or a time. Before the switch date, Reps are read as tenths of a mile (34 → 3.4 mi). From that date on, Reps are minutes, and the distance is estimated from your average speed.</p>
      <label class="field-label">Reps became minutes on
        <input type="date" id="dc-cutoff" class="text-input" value="${esc(cutoff)}">
      </label>
      <label class="field-label">Average speed (${unit} per minute)
        <input type="number" inputmode="decimal" step="0.01" min="0" id="dc-speed" class="text-input" value="${esc(fmtSpeed(metersPerMin))}">
      </label>
      <p class="modal-body" id="dc-speed-note"></p>
      <div class="rec-list" id="dc-list"></div>
      <p class="modal-body" id="dc-summary"></p>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-act="skip">Not now</button>
        <button class="btn btn-primary" data-act="fix">Convert</button>
      </div>`);
    const cutIn = el.querySelector('#dc-cutoff');
    const speedIn = el.querySelector('#dc-speed');
    let plan = [];
    const draw = () => {
      plan = planDistanceConversion(sets, { cutoff, metersPerMin })
        .sort((a, b) => (a.from.date < b.from.date ? 1 : a.from.date > b.from.date ? -1 : 0));
      el.querySelector('#dc-speed-note').textContent = speedFromData
        ? `Your rides before the switch that logged both average ${fmtSpeed(speedFromData)} ${unit}/min.`
        : '';
      el.querySelector('#dc-list').innerHTML = plan.map(p => `
        <div class="rec-row">
          <span class="rec-date">${esc(p.from.date)}</span>
          <span>L${p.from.level || 0} · ${p.from.reps ? `${p.from.reps} reps` : timeToString(p.from.time)} →
            ${p.mode === 'distance'
              ? `${fmtDist(p.set.distance)}${p.set.time > 0 ? ` · ${timeToString(p.set.time)}` : ''}`
              : `≈${fmtDist(p.set.distance)} · ${timeToString(p.set.time)}`}</span>
        </div>`).join('');
      const nd = plan.filter(p => p.mode === 'distance').length;
      el.querySelector('#dc-summary').textContent =
        `${nd} set${nd === 1 ? '' : 's'} read as distance, ${plan.length - nd} as minutes with an estimated distance (≈).`;
    };
    cutIn.onchange = () => {
      cutoff = cutIn.value;
      speedFromData = fitted();
      if (!speedTouched && speedFromData) { metersPerMin = speedFromData; speedIn.value = fmtSpeed(metersPerMin); }
      draw();
    };
    speedIn.oninput = () => {
      const v = parseFloat(speedIn.value);
      if (v > 0) { metersPerMin = displayDistToM(v); speedTouched = true; draw(); }
    };
    draw();
    el.querySelector('[data-act=skip]').onclick = () => { close(); resolve(); };
    el.querySelector('[data-act=fix]').onclick = async () => {
      await db.bulkPut('sets', plan.map(p => p.set));
      close();
      toast(`Converted ${plan.length} set${plan.length === 1 ? '' : 's'} to distance`);
      resolve();
    };
  });
}

// ---------------------------------------------------------------------------
// Category management

async function renderCategories() {
  const [categories, exercises] = await Promise.all([allCategories(), allExercises()]);
  const counts = new Map();
  for (const e of exercises) counts.set(e.categoryId, (counts.get(e.categoryId) || 0) + 1);

  $app().innerHTML = `
    ${header({ title: 'Categories', showBack: true })}
    <main class="content">
      <button class="btn btn-ghost btn-block" id="new-cat">＋ New category</button>
      ${categories.map(c => `
        <div class="list-row" data-catrow="${c.id}">
          <span class="row-label">${esc(c.name)} <span class="row-sub">${counts.get(c.id) || 0} exercises</span></span>
          <button class="icon-btn" data-editcat="${c.id}">⋮</button>
        </div>`).join('')}
    </main>`;
  const root = $app();
  wireHeader(root);
  root.querySelector('#new-cat').onclick = () => categoryEditor(null);
  root.querySelectorAll('[data-editcat]').forEach(b => b.onclick = async () => {
    const cat = await db.get('categories', parseInt(b.dataset.editcat, 10));
    if (cat) categoryEditor(cat);
  });
}

async function categoryEditor(existing) {
  const { el, close } = openModal(`
    <h3>${existing ? 'Edit Category' : 'New Category'}</h3>
    <label class="field-label">Name
      <input type="text" id="cat-name" class="text-input" value="${esc(existing?.name || '')}" autocomplete="off">
    </label>
    <div class="modal-actions">
      ${existing ? '<button class="btn btn-danger" data-act="delete">Delete</button>' : ''}
      <span class="flex-spacer"></span>
      <button class="btn btn-ghost" data-act="cancel">Cancel</button>
      <button class="btn btn-primary" data-act="save">Save</button>
    </div>`);
  el.querySelector('[data-act=cancel]').onclick = close;
  el.querySelector('[data-act=save]').onclick = async () => {
    const name = el.querySelector('#cat-name').value.trim();
    if (!name) { toast('Name is required'); return; }
    const rec = existing
      ? { ...existing, name, nameLower: name.toLowerCase() }
      : { name, nameLower: name.toLowerCase(), sort: 100 };
    try { await db.put('categories', rec); } catch { toast('That category already exists'); return; }
    close();
    rerender();
  };
  el.querySelector('[data-act=delete]')?.addEventListener('click', async () => {
    const inCat = (await db.getAllByIndex('exercises', 'categoryId', existing.id));
    if (inCat.length) {
      toast(`Move or delete its ${inCat.length} exercises first`);
      return;
    }
    const ok = await confirmDialog({ title: `Delete ${existing.name}?`, body: 'The category is empty and will be removed.', okLabel: 'Delete', danger: true });
    if (!ok) return;
    await db.del('categories', existing.id);
    close();
    rerender();
  });
}

// ---------------------------------------------------------------------------
// Exercise screen: Track / History / Graph / Records

const trackDraft = {}; // per-exercise input drafts, survives tab switches

async function renderExercise(exerciseId, tab) {
  const ex = await db.get('exercises', exerciseId);
  if (!ex) { back(); return; }
  const tabs = [
    ['track', 'Track'], ['history', 'History'], ['graph', 'Graph'], ['records', 'Records'],
  ];
  $app().innerHTML = `
    ${header({ title: esc(ex.name), showBack: true })}
    <nav class="tabbar">
      ${tabs.map(([id, label]) =>
        `<button class="tab ${tab === id ? 'tab-active' : ''}" data-tab="${id}">${label}</button>`).join('')}
    </nav>
    <main class="content" id="tab-content"></main>`;
  const root = $app();
  wireHeader(root);
  root.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => {
    replaceView(() => renderExercise(exerciseId, b.dataset.tab));
  });
  const body = root.querySelector('#tab-content');
  if (tab === 'track') await renderTrackTab(body, ex);
  else if (tab === 'history') await renderHistoryTab(body, ex);
  else if (tab === 'graph') await renderGraphTab(body, ex);
  else await renderRecordsTab(body, ex);
}

async function renderTrackTab(body, ex) {
  const isCardio = typeUsesDist(ex.type);
  const usesLevel = typeUsesLevel(ex.type);
  const usesReps = typeUsesReps(ex.type);
  const usesTime = typeUsesTime(ex.type);
  const allSets = await setsForExercise(ex.id);
  const prIds = computePRIds(allSets, ex.type, ex.levelKind);
  const daySets = allSets.filter(s => s.date === state.date);
  const draft = trackDraft[ex.id] || {};
  let selectedId = draft.selectedId && daySets.some(s => s.id === draft.selectedId) ? draft.selectedId : null;

  // Prefill from: selected set > draft > last set today > last workout
  const usesIntensity = ex.type === 'intensity_time';
  let pre = { weight: '', reps: '', dist: '', timeH: '', timeM: '', timeS: '', level: '', intensity: '', comment: '' };
  const fillFrom = s => {
    pre = {
      weight: s.weight > 0 ? fmtWeight(s.weight) : '',
      reps: s.reps > 0 ? String(s.reps) : '',
      dist: s.distance > 0 ? fmtNum(mToDisplayDist(s.distance)) : '',
      ...timeParts(s.time),
      level: s.level > 0 ? String(s.level) : '',
      intensity: s.intensity > 0 ? String(s.intensity) : '',
      comment: s.comment || '',
    };
  };
  // Set numbers advance on their own: after saving set 2, the tracker offers
  // set 3; a fresh day starts back at set 1. Resistance levels just carry over.
  const autoAdvance = usesLevel && ex.levelKind !== 'resistance';
  if (selectedId) fillFrom(daySets.find(s => s.id === selectedId));
  else if (draft.weight !== undefined) pre = { ...pre, ...draft };
  else if (daySets.length) {
    fillFrom(daySets[daySets.length - 1]);
    if (autoAdvance) pre.level = String((daySets[daySets.length - 1].level || 0) + 1);
  } else if (allSets.length) {
    fillFrom(allSets[allSets.length - 1]);
    if (autoAdvance) pre.level = '1';
  } else if (usesLevel) pre.level = '1';
  if (selectedId) pre.comment = daySets.find(s => s.id === selectedId)?.comment || '';

  const inc = S.weightIncrement || (isMetric() ? 2.5 : 5);

  body.innerHTML = `
    <button class="ex-note" id="ex-note">${ex.notes
      ? `${icon('pencil')}<span class="ex-note-text">${esc(ex.notes)}</span>`
      : `<span class="ex-note-empty">${icon('pencil')}Add note</span>`}</button>
    <div class="track-wrap">
    <div class="track-date">${esc(fmtDateLong(state.date))}</div>
    ${usesIntensity ? `
      <div class="field-block">
        <div class="field-title">INTENSITY</div>
        <div class="int-picker" role="radiogroup" aria-label="Intensity">
          ${INTENSITIES.map(i => `<button class="int-pick int-${i.id}${pre.intensity === String(i.id) ? ' int-picked' : ''}" role="radio"
            aria-checked="${pre.intensity === String(i.id)}" data-intensity="${i.id}">${i.label}</button>`).join('')}
        </div>
        <input type="hidden" id="in-intensity" value="${esc(pre.intensity)}">
      </div>` : ''}
    ${usesLevel ? `
      <div class="field-block">
        <div class="field-title">${levelFieldTitle(ex)}</div>
        <div class="stepper">
          <button class="step-btn" data-step="level:-1">−</button>
          <input type="number" inputmode="numeric" step="1" min="0" id="in-level" value="${esc(pre.level)}">
          <button class="step-btn" data-step="level:1">＋</button>
        </div>
      </div>` : ''}
    ${isCardio ? `
      <div class="field-block">
        <div class="field-title">DISTANCE (${distUnitLabel()})</div>
        <div class="stepper">
          <button class="step-btn" data-step="dist:-0.5">−</button>
          <input type="number" inputmode="decimal" step="any" min="0" id="in-dist" value="${esc(pre.dist)}">
          <button class="step-btn" data-step="dist:0.5">＋</button>
        </div>
      </div>` : ''}
    ${ex.type === 'weight_reps' ? `
      <div class="field-block">
        <div class="field-title">WEIGHT (${getUnit()})</div>
        <div class="stepper">
          <button class="step-btn" data-step="weight:-${inc}">−</button>
          <input type="number" inputmode="decimal" step="any" min="0" id="in-weight" value="${esc(pre.weight)}">
          <button class="step-btn" data-step="weight:${inc}">＋</button>
        </div>
      </div>` : ''}
    ${usesReps ? `
      <div class="field-block">
        <div class="field-title">REPS</div>
        <div class="stepper">
          <button class="step-btn" data-step="reps:-1">−</button>
          <input type="number" inputmode="numeric" step="1" min="0" id="in-reps" value="${esc(pre.reps)}">
          <button class="step-btn" data-step="reps:1">＋</button>
        </div>
      </div>` : ''}
    ${usesTime ? `
      <div class="field-block">
        <div class="field-title">TIME (hrs : min : sec)</div>
        <div class="stepper">
          <button class="step-btn" data-timestep="-60">−</button>
          <div class="time-parts">
            <input type="number" inputmode="numeric" step="1" min="0" id="in-time-h" value="${esc(pre.timeH)}" placeholder="0" aria-label="Hours">
            <span class="time-sep">:</span>
            <input type="number" inputmode="numeric" step="1" min="0" id="in-time-m" value="${esc(pre.timeM)}" placeholder="0" aria-label="Minutes">
            <span class="time-sep">:</span>
            <input type="number" inputmode="numeric" step="1" min="0" id="in-time-s" value="${esc(pre.timeS)}" placeholder="0" aria-label="Seconds">
          </div>
          <button class="step-btn" data-timestep="60">＋</button>
        </div>
      </div>` : ''}
    <input type="text" id="in-comment" class="text-input comment-input" placeholder="Comment (optional)" value="${esc(pre.comment)}" autocomplete="off">
    <div class="track-actions">
      ${selectedId
        ? `<button class="btn btn-primary" id="btn-update">Update</button>
           <button class="btn btn-danger" id="btn-delete">Delete</button>`
        : `<button class="btn btn-primary" id="btn-save">Save</button>
           <button class="btn btn-gray" id="btn-clear">Clear</button>`}
    </div>
    <div class="timer-row">
      <button class="timer-btn" id="btn-timer">${restTimer.running ? restTimer.label() : '⏱ Rest timer ' + timeToString(S.restSeconds)}</button>
    </div>
    </div>
    <div class="set-list">
      ${daySets.map((s, i) =>
        setRowHTML(s, ex, i, 'set-row-tappable' + (s.id === selectedId ? ' set-row-selected' : ''), prIds.has(s.id))).join('')}
    </div>`;

  body.querySelector('#ex-note').onclick = () => {
    const { el, close } = openModal(`
      <h3>Note — ${esc(ex.name)}</h3>
      <textarea id="note-text" class="text-input notes-input" rows="4" placeholder="Seat height, band color, grip…">${esc(ex.notes || '')}</textarea>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-act="cancel">Cancel</button>
        <button class="btn btn-primary" data-act="save">Save</button>
      </div>`);
    el.querySelector('[data-act=cancel]').onclick = close;
    el.querySelector('[data-act=save]').onclick = async () => {
      await db.put('exercises', { ...ex, notes: el.querySelector('#note-text').value.trim() });
      close();
      rerender();
    };
  };

  const val = id => body.querySelector(id)?.value ?? '';
  const readTime = () =>
    (parseInt(val('#in-time-h'), 10) || 0) * 3600 +
    (parseInt(val('#in-time-m'), 10) || 0) * 60 +
    (parseInt(val('#in-time-s'), 10) || 0);
  const readInputs = () => ({
    weight: parseFloat(val('#in-weight')) || 0,
    reps: parseInt(val('#in-reps'), 10) || 0,
    dist: parseFloat(val('#in-dist')) || 0,
    time: readTime(),
    level: parseInt(val('#in-level'), 10) || 0,
    intensity: parseInt(val('#in-intensity'), 10) || 0,
    comment: val('#in-comment').trim(),
  });
  const saveDraft = () => {
    trackDraft[ex.id] = {
      selectedId,
      weight: val('#in-weight'), reps: val('#in-reps'),
      dist: val('#in-dist'),
      timeH: val('#in-time-h'), timeM: val('#in-time-m'), timeS: val('#in-time-s'),
      level: val('#in-level'), intensity: val('#in-intensity'), comment: val('#in-comment'),
    };
  };
  body.querySelectorAll('input').forEach(i => i.addEventListener('input', saveDraft));
  body.querySelectorAll('[data-intensity]').forEach(b => b.onclick = () => {
    body.querySelector('#in-intensity').value = b.dataset.intensity;
    body.querySelectorAll('[data-intensity]').forEach(o => {
      const on = o === b;
      o.classList.toggle('int-picked', on);
      o.setAttribute('aria-checked', String(on));
    });
    saveDraft();
  });

  // Numeric keypads can't easily clear a field first, so focusing a number
  // box selects its whole value — typing simply replaces it.
  ['#in-reps', '#in-time-h', '#in-time-m', '#in-time-s'].forEach(sel => {
    const inp = body.querySelector(sel);
    if (inp) inp.addEventListener('focus', () => setTimeout(() => inp.select(), 0));
  });

  const stepTarget = { weight: '#in-weight', reps: '#in-reps', dist: '#in-dist', level: '#in-level' };
  body.querySelectorAll('[data-step]').forEach(b => b.onclick = () => {
    const [field, delta] = b.dataset.step.split(':');
    const input = body.querySelector(stepTarget[field]);
    const cur = parseFloat(input.value) || 0;
    const next = Math.max(0, cur + parseFloat(delta));
    input.value = fmtNum(next);
    saveDraft();
  });
  body.querySelectorAll('[data-timestep]').forEach(b => b.onclick = () => {
    const next = Math.max(0, readTime() + parseInt(b.dataset.timestep, 10));
    const p = timeParts(next);
    body.querySelector('#in-time-h').value = p.timeH;
    body.querySelector('#in-time-m').value = p.timeM;
    body.querySelector('#in-time-s').value = p.timeS;
    saveDraft();
  });

  const buildRecord = base => {
    const v = readInputs();
    // Intensity / Time keeps a set's other numbers (a converted set's
    // original level or weight), so a later re-sort still has them.
    if (usesIntensity) {
      return { ...base, exerciseId: ex.id, date: state.date, intensity: v.intensity, time: v.time, comment: v.comment };
    }
    return {
      ...base,
      exerciseId: ex.id,
      date: state.date,
      weight: ex.type === 'weight_reps' ? displayToKg(v.weight) : 0,
      reps: usesReps ? v.reps : 0,
      distance: isCardio ? displayDistToM(v.dist) : 0,
      time: usesTime ? v.time : 0,
      level: usesLevel ? v.level : 0,
      comment: v.comment,
    };
  };

  body.querySelector('#btn-save')?.addEventListener('click', async () => {
    const v = readInputs();
    if (usesReps && v.reps <= 0) { toast('Enter at least 1 rep'); return; }
    if (isCardio && v.dist <= 0 && v.time <= 0) { toast('Enter a distance or time'); return; }
    if (ex.type === 'level_time' && v.time <= 0) { toast('Enter a time'); return; }
    if (usesLevel && v.level <= 0) {
      toast(ex.levelKind === 'resistance' ? 'Enter the resistance level' : 'Enter the set number');
      return;
    }
    if (usesIntensity && !v.intensity) { toast('Pick easy, medium or hard'); return; }
    if (usesIntensity && v.time <= 0) { toast('Enter a time'); return; }
    const newId = await db.put('sets', buildRecord(usesIntensity
      ? { weight: 0, reps: 0, distance: 0, level: 0, seq: nextSeq() } : { seq: nextSeq() }));
    delete trackDraft[ex.id];
    const after = await setsForExercise(ex.id);
    if (computePRIds(after, ex.type, ex.levelKind).has(newId)) toast('🏆 New personal record!');
    if (S.restSeconds > 0 && usesReps) restTimer.start(S.restSeconds);
    rerender();
  });
  body.querySelector('#btn-timer')?.addEventListener('click', () => {
    restTimer.running ? restTimer.stop() : restTimer.start(S.restSeconds);
    rerender();
  });
  body.querySelector('#btn-update')?.addEventListener('click', async () => {
    const orig = daySets.find(s => s.id === selectedId);
    await db.put('sets', buildRecord(usesIntensity ? orig : { id: orig.id, seq: orig.seq }));
    delete trackDraft[ex.id];
    rerender();
  });
  body.querySelector('#btn-delete')?.addEventListener('click', async () => {
    await db.del('sets', selectedId);
    delete trackDraft[ex.id];
    rerender();
  });
  body.querySelector('#btn-clear')?.addEventListener('click', () => {
    trackDraft[ex.id] = { selectedId: null, weight: '', reps: '', dist: '', timeH: '', timeM: '', timeS: '', level: '', comment: '' };
    rerender();
  });
  body.querySelectorAll('[data-set]').forEach(row => row.onclick = () => {
    const id = parseInt(row.dataset.set, 10);
    trackDraft[ex.id] = { selectedId: id === selectedId ? null : id };
    rerender();
  });
}

async function renderHistoryTab(body, ex) {
  const sets = await setsForExercise(ex.id);
  if (!sets.length) {
    body.innerHTML = '<div class="empty-state"><p>No sets logged yet.</p></div>';
    return;
  }
  const prIds = computePRIds(sets, ex.type, ex.levelKind);
  const byDate = new Map();
  for (const s of sets) {
    if (!byDate.has(s.date)) byDate.set(s.date, []);
    byDate.get(s.date).push(s);
  }
  const info = scoreInfo(sets, ex.type, ex.levelKind);
  const scoreByDate = new Map(workoutScores(sets, ex.type, ex.levelKind).map(p => [p.date, p.score]));
  const dates = [...byDate.keys()].sort().reverse();
  const PAGE = 60;
  let shown = 0;

  body.innerHTML = '<div id="history-list"></div><button class="btn btn-ghost btn-block" id="history-more">Show more</button>';
  const list = body.querySelector('#history-list');
  const moreBtn = body.querySelector('#history-more');

  const renderPage = () => {
    const chunk = dates.slice(shown, shown + PAGE);
    shown += chunk.length;
    list.insertAdjacentHTML('beforeend', chunk.map(date => `
      <div class="history-day" data-date="${date}">
        <div class="history-date">${esc(fmtDateLong(date))}${scoreByDate.has(date)
          ? `<span class="history-score">Score ${esc(scoreDisplay(info, scoreByDate.get(date)).text)}</span>` : ''}</div>
        ${byDate.get(date).map((s, i) => {
          const [a, b] = describeCols(s, ex);
          return `
          <div class="set-row">
            <span class="set-num">${i + 1}</span>
            <span class="set-w">${esc(a)}</span>
            <span class="set-r">${esc(b)}</span>
            <span class="set-flags">${prIds.has(s.id) ? '<span class="pr-flag" title="Personal record">🏆</span>' : ''}</span>
            ${s.comment ? `<span class="set-comment">${esc(s.comment)}</span>` : ''}
          </div>`;
        }).join('')}
      </div>`).join(''));
    if (shown >= dates.length) moreBtn.style.display = 'none';
    list.querySelectorAll('.history-day:not([data-wired])').forEach(dayEl => {
      dayEl.dataset.wired = '1';
      dayEl.onclick = () => {
        state.date = dayEl.dataset.date;
        replaceView(() => renderExercise(ex.id, 'track'));
      };
    });
  };
  moreBtn.onclick = renderPage;
  renderPage();
}

const GRAPH_METRICS = {
  weight_reps: [
    ['score', 'Score'],
    ['maxWeight', 'Max Weight'],
    ['e1rm', 'Est. 1RM'],
    ['volume', 'Volume'],
    ['maxReps', 'Max Reps'],
    ['totalReps', 'Total Reps'],
  ],
  distance_time: [
    ['score', 'Score'],
    ['distance', 'Distance'],
    ['totalTime', 'Total Time'],
    ['maxTime', 'Max Time'],
    ['pace', 'Pace'],
  ],
  level_reps: [
    ['score', 'Score'],
    ['maxReps', 'Max Reps'],
    ['totalReps', 'Total Reps'],
    ['maxLevel', 'Max Level'],
  ],
  level_time: [
    ['score', 'Score'],
    ['totalTime', 'Total Time'],
    ['maxTime', 'Max Time'],
    ['maxLevel', 'Max Level'],
  ],
  level_distance: [
    ['score', 'Score'],
    ['distance', 'Distance'],
    ['totalTime', 'Total Time'],
    ['maxLevel', 'Max Level'],
    ['pace', 'Pace'],
  ],
  intensity_time: [
    ['score', 'Score'],
    ['totalTime', 'Total Time'],
    ['hardTime', 'Hard Time'],
    ['avgIntensity', 'Avg Intensity'],
  ],
};
const GRAPH_RANGES = [
  ['3m', '3M', 91], ['6m', '6M', 182], ['1y', '1Y', 365],
  ['2y', '2Y', 730], ['3y', '3Y', 1095], ['all', 'All', Infinity],
];
const TREND_WINDOWS = [7, 14, 30, 60, 90, 180]; // days
const graphPrefs = {}; // per-exercise metric/range/trend selection

async function renderGraphTab(body, ex) {
  const metrics = GRAPH_METRICS[ex.type] || GRAPH_METRICS.weight_reps;
  const pref = graphPrefs[ex.id] ||
    (graphPrefs[ex.id] = { metric: metrics[0][0], range: 'all', trend: false, trendWindow: 30 });
  const sets = await setsForExercise(ex.id);

  const rangeDays = GRAPH_RANGES.find(r => r[0] === pref.range)?.[2] ?? Infinity;
  const cutoff = Number.isFinite(rangeDays) ? addDays(todayStr(), -rangeDays) : '0000-00-00';

  const byDate = new Map();
  for (const s of sets) {
    if (!byDate.has(s.date)) byDate.set(s.date, []);
    byDate.get(s.date).push(s);
  }

  const info = scoreInfo(sets, ex.type, ex.levelKind);
  const agg = (daySets, metric) => {
    switch (metric) {
      case 'score': {
        const score = dayScore(daySets, info.scoreOf, info.extraOf, info.decay);
        return score > 0 ? scoreDisplay(info, score).value : 0;
      }
      case 'maxWeight': return kgToDisplay(Math.max(...daySets.map(s => s.weight)));
      case 'e1rm': return kgToDisplay(Math.max(...daySets.map(s => est1RM(s.weight, s.reps))));
      case 'volume': return kgToDisplay(daySets.reduce((a, s) => a + s.weight * s.reps, 0));
      case 'maxReps': return Math.max(...daySets.map(s => s.reps));
      case 'totalReps': return daySets.reduce((a, s) => a + s.reps, 0);
      case 'maxLevel': return Math.max(...daySets.map(s => s.level || 0));
      case 'distance': return daySets.reduce((a, s) => a + mToDisplayDist(s.distance), 0);
      case 'totalTime': return daySets.reduce((a, s) => a + s.time, 0) / 60; // minutes
      case 'maxTime': return Math.max(...daySets.map(s => s.time)) / 60; // minutes
      case 'hardTime': return daySets.reduce((a, s) => a + (s.intensity === 3 ? s.time : 0), 0) / 60;
      case 'avgIntensity': { // time-weighted, 1 easy … 3 hard
        const rated = daySets.filter(s => s.intensity > 0 && s.time > 0);
        const time = rated.reduce((a, s) => a + s.time, 0);
        return time > 0 ? rated.reduce((a, s) => a + s.intensity * s.time, 0) / time : 0;
      }
      case 'pace': {
        const dist = daySets.reduce((a, s) => a + mToDisplayDist(s.distance), 0);
        const time = daySets.reduce((a, s) => a + s.time, 0);
        return dist > 0 ? time / 60 / dist : 0;
      }
      default: return 0;
    }
  };

  // Aggregate the full history, then clip to the range for display — the
  // trailing average needs the points just before the cutoff so the curve
  // starts out right instead of averaging over a truncated window.
  const allPoints = [...byDate.keys()].sort()
    .map(date => ({ date, value: agg(byDate.get(date), pref.metric) }))
    .filter(p => p.value > 0);
  const points = allPoints.filter(p => p.date >= cutoff);

  let trend = null;
  if (pref.trend) {
    const win = pref.trendWindow * 86_400_000;
    const xs = allPoints.map(p => Date.parse(p.date + 'T00:00:00Z'));
    let j = 0, sum = 0;
    trend = allPoints.map((p, i) => {
      sum += p.value;
      while (xs[j] < xs[i] - win) { sum -= allPoints[j].value; j++; }
      return { date: p.date, value: sum / (i - j + 1) };
    }).filter(p => p.date >= cutoff);
  }

  const unitFor = {
    score: scoreDisplay(info, 1).unit,
    maxWeight: getUnit(), e1rm: getUnit(), volume: getUnit(),
    maxReps: 'reps', totalReps: 'reps', maxLevel: '',
    distance: distUnitLabel(), totalTime: '', maxTime: '', pace: `min/${distUnitLabel()}`,
    hardTime: '', avgIntensity: '1 easy – 3 hard',
  }[pref.metric] || '';

  const rangeLabels = {
    '3m': '3 Months', '6m': '6 Months', '1y': '1 Year',
    '2y': '2 Years', '3y': '3 Years', all: 'All Time',
  };
  body.innerHTML = `
    <div class="graph-wrap">
      <div class="graph-controls">
        <select id="g-metric" aria-label="Metric">
          ${metrics.map(([id, label]) =>
            `<option value="${id}" ${pref.metric === id ? 'selected' : ''}>${label}</option>`).join('')}
        </select>
        <select id="g-range" aria-label="Time range">
          ${GRAPH_RANGES.map(([id]) =>
            `<option value="${id}" ${pref.range === id ? 'selected' : ''}>${rangeLabels[id]}</option>`).join('')}
        </select>
      </div>
      <div class="trend-controls">
        <button id="g-trend" class="trend-toggle${pref.trend ? ' trend-on' : ''}" aria-pressed="${pref.trend}">
          <span class="trend-swatch"></span>Average
        </button>
        ${pref.trend ? `
          <select id="g-window" aria-label="Averaging window">
            ${TREND_WINDOWS.map(d =>
              `<option value="${d}" ${pref.trendWindow === d ? 'selected' : ''}>${d}-day window</option>`).join('')}
          </select>` : ''}
      </div>
      <div class="chart-title">${esc(metrics.find(m => m[0] === pref.metric)?.[1] || '')}${unitFor ? ` (${esc(unitFor)})` : ''}</div>
      <div id="chart"></div>
    </div>`;

  body.querySelector('#g-metric').onchange = e => {
    pref.metric = e.target.value;
    renderGraphTab(body, ex);
  };
  body.querySelector('#g-range').onchange = e => {
    pref.range = e.target.value;
    renderGraphTab(body, ex);
  };
  body.querySelector('#g-trend').onclick = () => {
    pref.trend = !pref.trend;
    renderGraphTab(body, ex);
  };
  const winSel = body.querySelector('#g-window');
  if (winSel) winSel.onchange = e => {
    pref.trendWindow = parseInt(e.target.value, 10);
    renderGraphTab(body, ex);
  };
  const isTimeMetric = pref.metric === 'totalTime' || pref.metric === 'maxTime' || pref.metric === 'hardTime';
  renderLineChart(body.querySelector('#chart'), points, {
    trend,
    formatValue: isTimeMetric
      ? v => timeToString(v * 60)
      : v => fmtNum(v, pref.metric === 'pace' || pref.metric === 'avgIntensity' ? 1 : v >= 1000 ? 0 : 1),
  });
}

async function renderRecordsTab(body, ex) {
  const sets = await setsForExercise(ex.id);
  if (!sets.length) {
    body.innerHTML = '<div class="empty-state"><p>No sets logged yet.</p></div>';
    return;
  }
  const tile = (label, value, date) => `
    <div class="stat-tile">
      <div class="stat-label">${label}</div>
      <div class="stat-value">${value}</div>
      <div class="stat-date">${esc(fmtDateLong(date))}</div>
    </div>`;

  if (ex.type === 'distance_time') {
    let maxDist = null, maxTime = null, bestPace = null;
    for (const s of sets) {
      if (s.distance > 0 && (!maxDist || s.distance > maxDist.distance)) maxDist = s;
      if (s.time > 0 && (!maxTime || s.time > maxTime.time)) maxTime = s;
      if (s.distance > 0 && s.time > 0) {
        const pace = s.time / mToDisplayDist(s.distance);
        if (!bestPace || pace < bestPace.pace) bestPace = { ...s, pace };
      }
    }
    body.innerHTML = `<div class="records-wrap"><div class="stat-grid">
      ${maxDist ? tile('Longest distance', `${fmtNum(mToDisplayDist(maxDist.distance))} ${distUnitLabel()}`, maxDist.date) : ''}
      ${maxTime ? tile('Longest time', timeToString(maxTime.time), maxTime.date) : ''}
      ${bestPace ? tile('Best pace', `${fmtNum(bestPace.pace / 60, 1)} min/${distUnitLabel()}`, bestPace.date) : ''}
    </div></div>`;
    return;
  }

  if (ex.type === 'intensity_time') {
    const info = scoreInfo(sets, ex.type, ex.levelKind);
    const best = workoutScores(sets, ex.type).reduce((b, p) => (!b || p.score > b.score ? p : b), null);
    const recs = intensityRecords(sets);
    const total = sets.reduce((a, s) => a + (s.time || 0), 0);
    const unsorted = sets.filter(s => !(s.intensity > 0)).length;
    const rows = recs.map(r => `<tr><td><span class="int-badge int-${r.intensity}">${intensityLabel(r.intensity)}</span></td>
      <td>${r.longest ? `${timeToString(r.longest.time)}${r.longest.intensity !== r.intensity ? ` <span class="rec-date">(${esc(intensityLabel(r.longest.intensity).toLowerCase())})</span>` : ''}` : '—'}</td>
      <td class="rec-date">${r.longest ? esc(r.longest.date) : ''}</td>
      <td>${r.mostInDay ? timeToString(r.mostInDay.time) : '—'}</td></tr>`).join('');
    body.innerHTML = `
      <div class="records-wrap">
      <div class="stat-grid">
        ${best ? tile('Best Score', esc(scoreDisplay(info, best.score).text), best.date) : ''}
        <div class="stat-tile">
          <div class="stat-label">Lifetime</div>
          <div class="stat-value">${esc(timeToString(total))}</div>
          <div class="stat-date">${new Set(sets.map(s => s.date)).size} workouts</div>
        </div>
      </div>
      <div class="chart-title">Longest at each intensity</div>
      <p class="rec-note">A set counts for its own intensity and every easier one: 30 hard minutes also prove 30 at medium. A 🏆 marks a set longer than any before at its intensity or harder. Score = minutes × ${INTENSITY_WEIGHT[1]} easy, × ${INTENSITY_WEIGHT[2]} medium, × ${INTENSITY_WEIGHT[3]} hard, added up for the workout.</p>
      <table class="rec-table">
        <thead><tr><th>Intensity</th><th>Longest set</th><th>Date</th><th>Most in a workout</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      ${unsorted ? `<p class="rec-note">${unsorted} set${unsorted === 1 ? ' has' : 's have'} no intensity yet. Sort them from ⋮ → Edit.</p>` : ''}
      </div>`;
    return;
  }

  const lifetimeTile = `
    <div class="stat-tile">
      <div class="stat-label">Lifetime</div>
      <div class="stat-value">${sets.length} sets</div>
      <div class="stat-date">${new Set(sets.map(s => s.date)).size} workouts</div>
    </div>`;

  // Set-numbered exercises: records are per workout, by how many sets
  // reached a value — the 3-set row is the most reps you hit on all of three
  // sets in one workout, so it never exceeds the 2-set row.
  // What a level exercise's records measure: reps, time or distance.
  const lm = {
    level_reps: { val: s => s.reps, fmt: v => `${v} reps`, noun: 'reps', most: 'Most reps' },
    level_time: { val: s => s.time, fmt: v => timeToString(v), noun: 'time', most: 'Longest time' },
    level_distance: {
      val: s => s.distance, fmt: v => `${fmtNum(mToDisplayDist(v))} ${distUnitLabel()}`,
      noun: 'distance', most: 'Longest distance',
    },
  }[ex.type];

  if (typeUsesLevel(ex.type) && ex.levelKind !== 'resistance') {
    const isReps = ex.type === 'level_reps';
    const fmtVal = lm.fmt;
    const records = setCountRecords(sets, ex.type);
    const top = records.get(1);
    const longest = records.get(records.size); // the earliest workout with the most sets
    const rows = [...records.keys()].sort((a, b) => a - b).map(n => {
      const r = records.get(n);
      return `<tr><td>${n}</td><td>${fmtVal(r.value)}</td><td class="rec-date">${esc(r.date)}</td></tr>`;
    }).join('');
    body.innerHTML = `
      <div class="records-wrap">
      <div class="stat-grid">
        ${top ? tile(lm.most, fmtVal(top.value), top.date) : ''}
        ${longest ? tile('Most sets', String(records.size), longest.date) : ''}
        ${lifetimeTile}
      </div>
      ${rows ? `
        <div class="chart-title">Best ${lm.noun} across N sets</div>
        <p class="rec-note">Each row is the best ${isReps ? 'rep count' : lm.noun} every one of that many sets reached in a single workout.</p>
        <table class="rec-table">
          <thead><tr><th>Sets</th><th>Best</th><th>Date</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>` : ''}
      </div>`;
    return;
  }

  if (typeUsesLevel(ex.type)) {
    const isReps = ex.type === 'level_reps';
    const noun = levelNoun(ex);
    const bestByLevel = new Map(); // level -> best set
    let best = null, topLevel = null;
    for (const s of sets) {
      const v = lm.val(s);
      if (!(v > 0)) continue;
      const lvl = s.level || 0;
      const cur = bestByLevel.get(lvl);
      if (!cur || v > lm.val(cur)) bestByLevel.set(lvl, s);
      if (!best || v > lm.val(best)) best = s;
      if (lvl > 0 && (!topLevel || lvl > (topLevel.level || 0))) topLevel = s;
    }
    const levelRows = [...bestByLevel.keys()].sort((a, b) => a - b).map(l => {
      const s = bestByLevel.get(l);
      return `<tr><td>${l}</td><td>${lm.fmt(lm.val(s))}</td><td class="rec-date">${esc(s.date)}</td></tr>`;
    }).join('');
    body.innerHTML = `
      <div class="records-wrap">
      <div class="stat-grid">
        ${best ? tile(lm.most,
          isReps ? `${best.reps} × ${noun.toLowerCase()} ${best.level || 0}` : lm.fmt(lm.val(best)), best.date) : ''}
        ${topLevel ? tile(`Highest ${noun.toLowerCase()}`, String(topLevel.level), topLevel.date) : ''}
        ${lifetimeTile}
      </div>
      ${levelRows ? `
        <div class="chart-title">Best ${lm.noun} per ${noun.toLowerCase()}</div>
        <table class="rec-table">
          <thead><tr><th>${noun}</th><th>Best</th><th>Date</th></tr></thead>
          <tbody>${levelRows}</tbody>
        </table>` : ''}
      </div>`;
    return;
  }

  let maxW = null, best1 = null, maxVol = null;
  for (const s of sets) {
    if (s.weight > 0 && (!maxW || s.weight > maxW.weight)) maxW = s;
    const e = est1RM(s.weight, s.reps);
    if (e > 0 && (!best1 || e > best1.e)) best1 = { ...s, e };
    const vol = s.weight * s.reps;
    if (vol > 0 && (!maxVol || vol > maxVol.vol)) maxVol = { ...s, vol };
  }
  const bestByReps = repRecords(sets);

  const repRows = [...bestByReps.keys()].sort((a, b) => a - b).map(r => {
    const s = bestByReps.get(r);
    return `<tr><td>${r}</td><td>${fmtWeight(s.weight)} ${getUnit()}</td><td class="rec-date">${esc(s.date)}</td></tr>`;
  }).join('');

  body.innerHTML = `
    <div class="records-wrap">
    <div class="stat-grid">
      ${maxW ? tile('Max weight', `${fmtWeight(maxW.weight)} ${getUnit()} × ${maxW.reps}`, maxW.date) : ''}
      ${best1 ? tile('Best est. 1RM', `${fmtNum(kgToDisplay(best1.e), 1)} ${getUnit()}`, best1.date) : ''}
      ${maxVol ? tile('Best set volume', `${fmtNum(kgToDisplay(maxVol.vol), 0)} ${getUnit()}`, maxVol.date) : ''}
      ${lifetimeTile}
    </div>
    ${repRows ? `
      <div class="chart-title">Rep records</div>
      <table class="rec-table">
        <thead><tr><th>Reps</th><th>Best weight</th><th>Date</th></tr></thead>
        <tbody>${repRows}</tbody>
      </table>` : ''}
    </div>`;
}

// ---------------------------------------------------------------------------
// Routines — ordered exercise lists; work down the list on gym day.

// Glowing flame badge: the brighter (and hotter-colored) the glow, the longer
// the current streak. Intensity keeps growing until GLOW_CAP completions.
function streakBadgeHTML(streak) {
  if (!streak) return '';
  return `
    <span class="streak-badge" style="--glow:${glowLevel(streak).toFixed(3)}"
      title="${streak} completion${streak === 1 ? '' : 's'} in a row">
      ${icon('flame')}<span class="streak-count">${streak}</span>
    </span>`;
}

async function renderRoutines() {
  const [routines, sets] = await Promise.all([db.getAll('routines'), db.getAll('sets')]);
  routines.sort((a, b) => a.name.localeCompare(b.name));
  const infoById = new Map(routines.map(r => {
    const items = routineItems(r);
    return [r.id, { items, stats: routineStats(items, sets, todayStr()) }];
  }));
  $app().innerHTML = `
    ${header({ title: 'Routines', showBack: true })}
    <main class="content">
      <div class="settings-section">Classes</div>
      ${PROGRAMS.map(p => {
        // Surface the enrolled level if there is one, else the furthest level
        // with any progress.
        const enrolled = p.levels.find(c => {
          const pr = courseProgress(c.id);
          return pr.active && nextDayIndex(c, pr.days) !== -1;
        });
        const shown = enrolled || [...p.levels].reverse().find(c => Object.keys(courseProgress(c.id).days).length);
        let status = esc(p.tagline), badge = '';
        if (shown) {
          const prog = courseProgress(shown.id);
          const next = nextDayIndex(shown, prog.days);
          status = next === -1
            ? `🏆 ${esc(shown.name)} complete!`
            : `${enrolled ? '▶ ' : ''}${esc(shown.name)}: ${Object.keys(prog.days).length} of ${shown.days.length} workouts done`;
          badge = streakBadgeHTML(courseStreak(prog.days, todayStr()));
        }
        return `
        <div class="list-row course-row" data-program="${p.id}">
          <span class="course-emoji">${p.emoji}</span>
          <div class="row-label">
            <div>${esc(p.name)}<span class="row-sub">3 levels · ${p.levels[0].weeks}–${p.levels[2].weeks} weeks</span></div>
            <div class="row-stats">${status}</div>
          </div>
          ${badge}
          <span class="row-chevron">›</span>
        </div>`;
      }).join('')}
      <p class="setting-note">Classes are ready-made plans in three difficulty levels: pick one, do today's workout, check off each set. No planning needed.</p>
      <div class="settings-section">My routines</div>
      <button class="btn btn-ghost btn-block" id="new-routine">＋ New routine</button>
      ${routines.map(r => {
        const { items, stats: st } = infoById.get(r.id);
        const totalSets = items.reduce((a, it) => a + Math.max(1, it.sets || 0), 0);
        return `
        <div class="list-row" data-routine="${r.id}">
          <div class="row-label">
            <div>${esc(r.name)}<span class="row-sub">${items.length} exercise${items.length === 1 ? '' : 's'} · ${totalSets} sets</span></div>
            <div class="row-stats">${st.total
              ? `${st.total} completion${st.total === 1 ? '' : 's'}${st.partial ? ` (${st.partial} partial)` : ''}${st.streak ? ` · streak ${st.streak}` : ''}`
              : '<span class="row-stats-empty">Not completed yet</span>'}</div>
          </div>
          ${streakBadgeHTML(st.streak)}
          <button class="icon-btn" data-editroutine="${r.id}">⋮</button>
        </div>`;
      }).join('') ||
        '<div class="empty-state"><p>No routines yet.</p><p class="empty-sub">Create one, or import your FitNotes backup — routines come with it.</p></div>'}
      ${routines.length ? `<p class="setting-note">A day counts as a completion when you log all of a routine's target sets; ${Math.round(PARTIAL_THRESHOLD * 100)}% of them counts as a partial. Streaks survive gaps of up to ${MAX_GAP_DAYS} days.</p>` : ''}
    </main>`;
  const root = $app();
  wireHeader(root);
  root.querySelectorAll('[data-program]').forEach(row => row.onclick = () => {
    const id = row.dataset.program;
    pushView(() => renderProgram(id));
  });
  root.querySelector('#new-routine').onclick = () => routineEditor(null);
  root.querySelectorAll('[data-routine]').forEach(row => row.onclick = e => {
    if (e.target.closest('[data-editroutine]')) return;
    const id = parseInt(row.dataset.routine, 10);
    pushView(() => renderRoutine(id));
  });
  root.querySelectorAll('[data-editroutine]').forEach(b => b.onclick = async () => {
    const r = await db.get('routines', parseInt(b.dataset.editroutine, 10));
    if (r) routineEditor(r);
  });
}

function routineEditor(existing) {
  const { el, close } = openModal(`
    <h3>${existing ? 'Edit Routine' : 'New Routine'}</h3>
    <label class="field-label">Name
      <input type="text" id="rt-name" class="text-input" value="${esc(existing?.name || '')}" autocomplete="off">
    </label>
    <div class="modal-actions">
      ${existing ? '<button class="btn btn-danger" data-act="delete">Delete</button>' : ''}
      <span class="flex-spacer"></span>
      <button class="btn btn-ghost" data-act="cancel">Cancel</button>
      <button class="btn btn-primary" data-act="save">Save</button>
    </div>`);
  el.querySelector('[data-act=cancel]').onclick = close;
  el.querySelector('[data-act=save]').onclick = async () => {
    const name = el.querySelector('#rt-name').value.trim();
    if (!name) { toast('Name is required'); return; }
    const rec = existing ? { ...existing, name } : { name, items: [] };
    const id = await db.put('routines', rec);
    close();
    if (!existing) pushView(() => renderRoutine(id));
    else rerender();
  };
  el.querySelector('[data-act=delete]')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: `Delete ${existing.name}?`,
      body: 'The routine is removed; logged sets are not affected.',
      okLabel: 'Delete', danger: true,
    });
    if (!ok) return;
    await db.del('routines', existing.id);
    close();
    rerender();
  });
}

async function renderRoutine(routineId) {
  const routine = await db.get('routines', routineId);
  if (!routine) { back(); return; }
  // migrate legacy exerciseIds to items in memory; persisted on the next edit
  const items = routineItems(routine);
  routine.items = items;
  delete routine.exerciseIds;
  const [exercises, daySets] = await Promise.all([allExercises(), setsForDate(state.date)]);
  const exById = new Map(exercises.map(e => [e.id, e]));
  const doneToday = new Map();
  for (const s of daySets) doneToday.set(s.exerciseId, (doneToday.get(s.exerciseId) || 0) + 1);

  const { done, want } = dayProgress(items, daySets);
  const frac = want ? done / want : 0;
  const fillCls = frac >= 1 ? 'rt-fill-full' : frac >= PARTIAL_THRESHOLD ? 'rt-fill-part' : '';

  $app().innerHTML = `
    ${header({
      title: esc(routine.name), showBack: true,
      right: `<button class="icon-btn" id="rt-add" title="Add exercise">${icon('plus')}</button>`,
    })}
    <main class="content">
      <div class="setting-note">${esc(fmtDateHeading(state.date))} — tap an exercise to log it, or its ×N to change its target sets.</div>
      ${items.length ? `
        <div class="rt-progress">
          <div class="rt-bar"><div class="rt-bar-fill ${fillCls}" style="width:${Math.min(100, Math.round(frac * 100))}%"></div></div>
          <span class="rt-progress-label">${done}/${want} sets${frac >= 1 ? ' ✓' : frac >= PARTIAL_THRESHOLD ? ' · partial' : ''}</span>
        </div>` : ''}
      ${items.map((it, i) => {
        const ex = exById.get(it.exerciseId);
        if (!ex) return '';
        const t = Math.max(1, it.sets || 0);
        const n = doneToday.get(it.exerciseId) || 0;
        return `
          <div class="list-row routine-row" data-ex="${it.exerciseId}">
            <span class="rt-done ${n >= t ? 'rt-done-yes' : n > 0 ? 'rt-done-part' : ''}">${n >= t ? '✓' : n > 0 ? '◐' : ''}</span>
            <span class="row-label">${esc(ex.name)}<span class="row-sub">${n}/${t} sets</span></span>
            <button class="icon-btn rt-sets" data-sets="${i}" aria-label="Target sets for ${esc(ex.name)}">×${t}</button>
            <button class="icon-btn rt-move" data-move="${i}:-1" aria-label="Move up">▲</button>
            <button class="icon-btn rt-move" data-move="${i}:1" aria-label="Move down">▼</button>
            <button class="icon-btn" data-remove="${i}" aria-label="Remove">✕</button>
          </div>`;
      }).join('') || '<div class="empty-state"><p>Empty routine.</p><p class="empty-sub">Tap ＋ to add exercises.</p></div>'}
    </main>`;

  const root = $app();
  wireHeader(root);
  root.querySelector('#rt-add').onclick = () => {
    state.pickFor = { routineId, depth: state.stack.length };
    pushView(renderExercisePicker);
  };
  root.querySelectorAll('.routine-row').forEach(row => row.onclick = e => {
    if (e.target.closest('.icon-btn')) return;
    const id = parseInt(row.dataset.ex, 10);
    pushView(() => renderExercise(id, 'track'));
  });
  root.querySelectorAll('[data-sets]').forEach(b => b.onclick = () => {
    const i = parseInt(b.dataset.sets, 10);
    const ex = exById.get(items[i].exerciseId);
    const { el, close } = openModal(`
      <h3>Target sets — ${esc(ex?.name || '')}</h3>
      <div class="stepper">
        <button class="step-btn" data-d="-1">−</button>
        <input type="number" inputmode="numeric" step="1" min="1" id="sets-n" value="${Math.max(1, items[i].sets || 0)}">
        <button class="step-btn" data-d="1">＋</button>
      </div>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-act="cancel">Cancel</button>
        <button class="btn btn-primary" data-act="save">Save</button>
      </div>`);
    const input = el.querySelector('#sets-n');
    el.querySelectorAll('[data-d]').forEach(s => s.onclick = () => {
      input.value = Math.max(1, (parseInt(input.value, 10) || 1) + parseInt(s.dataset.d, 10));
    });
    el.querySelector('[data-act=cancel]').onclick = close;
    el.querySelector('[data-act=save]').onclick = async () => {
      items[i].sets = Math.max(1, parseInt(input.value, 10) || 1);
      await db.put('routines', routine);
      close();
      rerender();
    };
  });
  root.querySelectorAll('[data-move]').forEach(b => b.onclick = async () => {
    const [i, d] = b.dataset.move.split(':').map(Number);
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    [items[i], items[j]] = [items[j], items[i]];
    await db.put('routines', routine);
    rerender();
  });
  root.querySelectorAll('[data-remove]').forEach(b => b.onclick = async () => {
    items.splice(parseInt(b.dataset.remove, 10), 1);
    await db.put('routines', routine);
    rerender();
  });
}

// ---------------------------------------------------------------------------
// Guided classes — preloaded multi-week programs (data in courses.js). Every
// day is a checklist: tap a set circle and a normal set record is written, so
// history, PRs and the calendar all see course workouts like any other.
// Progress lives in the courseProgress setting:
//   { [courseId]: { startedAt, finishedAt, active, days: { [dayIdx]: date } } }
// `active` marks the class as officially started (shown on the home screen)
// until it's finished or left. Records written before the field existed
// count as active while they have progress and no finish date.

function courseProgress(courseId) {
  const p = (S.courseProgress || {})[courseId];
  const days = { ...(p?.days || {}) };
  return {
    startedAt: p?.startedAt || null,
    finishedAt: p?.finishedAt || null,
    active: p?.active ?? (Object.keys(days).length > 0 && !p?.finishedAt),
    days,
  };
}

async function saveCourseProgress(courseId, prog) {
  await setSetting('courseProgress', { ...(S.courseProgress || {}), [courseId]: prog });
}

// Map block exercise names to store records, creating any that don't exist
// yet (matched case-insensitively, so seed exercises like Push Up are reused).
async function ensureCourseExercises(course) {
  const [cats, exercises] = await Promise.all([db.getAll('categories'), db.getAll('exercises')]);
  const catByName = new Map(cats.map(c => [c.nameLower, c]));
  const exByName = new Map(exercises.map(e => [e.nameLower, e]));
  const out = new Map();
  for (const day of course.days) {
    for (const b of day.blocks) {
      if (out.has(b.name)) continue;
      let ex = exByName.get(b.name.toLowerCase());
      if (!ex) {
        const spec = COURSE_EXERCISES[b.name];
        let cat = catByName.get(spec.category.toLowerCase());
        if (!cat) {
          cat = { name: spec.category, nameLower: spec.category.toLowerCase(), sort: 100 + catByName.size };
          cat.id = await db.put('categories', cat);
          catByName.set(cat.nameLower, cat);
        }
        ex = spec.timed
          ? { name: b.name, nameLower: b.name.toLowerCase(), categoryId: cat.id, type: 'level_time', levelKind: 'set' }
          : { name: b.name, nameLower: b.name.toLowerCase(), categoryId: cat.id, type: 'weight_reps' };
        ex.id = await db.put('exercises', ex);
        exByName.set(ex.nameLower, ex);
      }
      out.set(b.name, ex);
    }
  }
  return out;
}

// Checking a set writes it as a regular record: bodyweight reps for rep
// blocks, a timed hold (level = set number) for `seconds` blocks.
function courseSetRecord(block, ex, setIndex, date) {
  return {
    exerciseId: ex.id, date, seq: nextSeq(),
    weight: 0,
    reps: block.seconds ? 0 : block.reps,
    distance: 0,
    time: block.seconds || 0,
    level: block.seconds ? setIndex + 1 : 0,
    comment: '',
  };
}

async function renderProgram(programId) {
  const p = programById(programId);
  if (!p) { back(); return; }
  $app().innerHTML = `
    ${header({ title: esc(p.name), showBack: true })}
    <main class="content">
      <div class="course-hero">
        <div class="course-hero-emoji">${p.emoji}</div>
        <div class="course-tagline">${esc(p.tagline)}</div>
        <div class="course-desc">${esc(p.description)}</div>
      </div>
      <div class="settings-section">Pick your level</div>
      ${p.levels.map(c => {
        const prog = courseProgress(c.id);
        const doneCount = Object.keys(prog.days).length;
        const next = nextDayIndex(c, prog.days);
        const status = !doneCount
          ? esc(c.tagline)
          : next === -1
            ? '🏆 Complete!'
            : `${prog.active ? '▶ ' : ''}${doneCount} of ${c.days.length} workouts done · next up: ${dayLabel(c, next)}`;
        return `
        <div class="list-row course-row" data-level="${c.id}">
          <span class="level-badge level-${c.level}">${c.level}</span>
          <div class="row-label">
            <div>${esc(c.name)}<span class="row-sub">${esc(c.levelLabel)} · ${c.weeks} weeks · ${c.daysPerWeek}×/week · ${c.minutes} min</span></div>
            <div class="row-stats">${status}</div>
          </div>
          ${doneCount ? streakBadgeHTML(courseStreak(prog.days, todayStr())) : ''}
          <span class="row-chevron">›</span>
        </div>`;
      }).join('')}
      <p class="setting-note">Haven't worked out in a while? Level 1 is the right place to start — every level ramps up week by week.</p>
    </main>`;
  const root = $app();
  wireHeader(root);
  root.querySelectorAll('[data-level]').forEach(row => row.onclick = () => {
    const id = row.dataset.level;
    pushView(() => renderCourse(id));
  });
}

async function renderCourse(courseId) {
  const course = courseById(courseId);
  if (!course) { back(); return; }
  const prog = courseProgress(courseId);
  const doneCount = Object.keys(prog.days).length;
  const next = nextDayIndex(course, prog.days);
  const streak = courseStreak(prog.days, todayStr());
  const wkN = weekCount(prog.days, todayStr());

  const weeksHtml = [];
  for (let w = 0; w < course.weeks; w++) {
    const chips = [];
    for (let d = 0; d < course.daysPerWeek; d++) {
      const idx = w * course.daysPerWeek + d;
      const done = !!prog.days[idx];
      chips.push(`
        <button class="course-day-chip ${done ? 'chip-done' : idx === next ? 'chip-next' : ''}"
          data-day="${idx}" title="${esc(course.days[idx].title)}${done ? ` — done ${prog.days[idx]}` : ''}">
          ${done ? '✓' : d + 1}
        </button>`);
    }
    weeksHtml.push(`
      <div class="course-week">
        <span class="course-week-label">Week ${w + 1}</span>
        <div class="course-week-days">${chips.join('')}</div>
      </div>`);
  }

  $app().innerHTML = `
    ${header({ title: esc(course.name), showBack: true })}
    <main class="content">
      <div class="course-hero">
        <div class="course-hero-emoji">${course.emoji}</div>
        <div class="course-tagline">${esc(course.tagline)}</div>
        <div class="course-desc">${esc(course.description)}</div>
        <div class="course-meta">${esc(course.levelLabel)} level · ${course.weeks} weeks · ${course.daysPerWeek} workouts a week · about ${course.minutes} minutes each · no equipment</div>
      </div>
      ${doneCount ? `
        <div class="course-stats">
          ${streakBadgeHTML(streak)}
          <span>${doneCount} of ${course.days.length} workouts done</span>
          <span>·</span>
          <span>${wkN} of ${course.daysPerWeek} this week</span>
        </div>` : ''}
      ${next === -1
        ? `<div class="day-done-banner">🏆 Class complete — all ${course.days.length} workouts${prog.finishedAt ? ` (finished ${esc(fmtDateLong(prog.finishedAt))})` : ''}. Amazing!</div>`
        : prog.active
          ? `<button class="btn btn-primary btn-block course-cta" id="course-go">
               Next up: ${dayLabel(course, next)} — ${esc(course.days[next].title)}
             </button>`
          : `<button class="btn btn-primary btn-block course-cta" id="course-go">
               ${doneCount ? `Rejoin: ${dayLabel(course, next)} — ${esc(course.days[next].title)}` : 'Start this class'}
             </button>`}
      ${weeksHtml.join('')}
      ${prog.active && next !== -1 ? '<button class="btn btn-ghost btn-block course-cta" id="course-leave">Take a break from this class</button>' : ''}
      ${doneCount ? '<button class="btn btn-ghost btn-block course-cta" id="course-reset">Start over from week 1</button>' : ''}
      <p class="setting-note">${prog.active
        ? 'Your class shows on the workout log for quick access. Tap any day to see or redo it.'
        : 'Starting a class pins it to your workout log. Tap any day to preview it.'}</p>
    </main>`;

  const root = $app();
  wireHeader(root);
  root.querySelector('#course-go')?.addEventListener('click', async () => {
    if (!prog.active) {
      await saveCourseProgress(courseId, {
        ...prog, active: true, finishedAt: null, startedAt: prog.startedAt || todayStr(),
      });
      toast(doneCount ? 'Welcome back! 💪' : `You're in — ${course.name} starts now! 💪`);
    }
    pushView(() => renderCourseDay(courseId, next));
  });
  root.querySelector('#course-leave')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Take a break?',
      body: 'The class comes off your workout log, but your progress is saved — rejoin any time.',
      okLabel: 'Take a break',
    });
    if (!ok) return;
    await saveCourseProgress(courseId, { ...prog, active: false });
    toast('Progress saved — see you soon');
    rerender();
  });
  root.querySelectorAll('[data-day]').forEach(b => b.onclick = () => {
    const idx = parseInt(b.dataset.day, 10);
    pushView(() => renderCourseDay(courseId, idx));
  });
  root.querySelector('#course-reset')?.addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Start over?',
      body: 'Course progress resets to week 1. Your logged workouts stay in the history.',
      okLabel: 'Start over', danger: true,
    });
    if (!ok) return;
    await saveCourseProgress(courseId, { startedAt: null, finishedAt: null, active: false, days: {} });
    rerender();
  });
}

async function renderCourseDay(courseId, dayIdx) {
  const course = courseById(courseId);
  const day = course?.days[dayIdx];
  if (!day) { back(); return; }
  const prog = courseProgress(courseId);
  const exByName = await ensureCourseExercises(course);
  const daySets = await setsForDate(state.date);

  // Check-off state is derived from today's logged sets, so it survives
  // re-renders, app restarts and edits made elsewhere in the app.
  const setsFor = b => daySets
    .filter(s => s.exerciseId === exByName.get(b.name).id)
    .sort((a, x) => (a.seq ?? 0) - (x.seq ?? 0));
  const countFor = b => Math.min(setsFor(b).length, b.sets);
  const done = day.blocks.reduce((a, b) => a + countFor(b), 0);
  const want = daySetCount(day);
  const complete = done >= want;

  if (complete && !prog.days[dayIdx]) {
    prog.days[dayIdx] = state.date;
    if (!prog.startedAt) prog.startedAt = state.date;
    if (nextDayIndex(course, prog.days) === -1) {
      // That was the class's last workout — officially finished.
      prog.active = false;
      prog.finishedAt = state.date;
    }
    await saveCourseProgress(courseId, prog);
  }

  $app().innerHTML = `
    ${header({ title: esc(course.name), showBack: true })}
    <main class="content">
      <div class="course-day-head">
        <div class="course-day-title">${dayLabel(course, dayIdx)} — ${esc(day.title)}</div>
        <div class="rt-progress">
          <div class="rt-bar"><div class="rt-bar-fill ${complete ? 'rt-fill-full' : ''}" style="width:${want ? Math.round(done / want * 100) : 0}%"></div></div>
          <span class="rt-progress-label">${done}/${want} sets${complete ? ' ✓' : ''}</span>
        </div>
      </div>
      <div class="course-note">🔆 ${esc(course.warmup)}</div>
      ${day.blocks.map((b, bi) => {
        const n = countFor(b);
        return `
        <div class="course-block">
          <div class="course-block-head">
            <span class="course-block-name">${esc(b.name)}</span>
            <span class="course-target">${blockTarget(b)}</span>
          </div>
          ${b.tip ? `<div class="course-tip">${esc(b.tip)}</div>` : ''}
          <div class="course-sets">
            ${Array.from({ length: b.sets }, (_, k) => `
              <button class="set-circle ${k < n ? 'set-circle-done' : ''}" data-check="${bi}:${k}"
                aria-label="${esc(b.name)} set ${k + 1}${k < n ? ' done' : ''}">${k < n ? '✓' : k + 1}</button>`).join('')}
          </div>
        </div>`;
      }).join('')}
      <div class="course-note">🧘 ${esc(course.cooldown)}</div>
      ${complete ? `
        <div class="day-done-banner">🎉 ${dayLabel(course, dayIdx)} done — you showed up and did the thing!</div>
        <button class="btn btn-primary btn-block course-cta" id="day-back">Back to ${esc(course.name)}</button>` : ''}
    </main>`;

  const root = $app();
  wireHeader(root);
  root.querySelector('#day-back')?.addEventListener('click', back);
  root.querySelectorAll('[data-check]').forEach(btn => btn.onclick = async () => {
    const [bi, k] = btn.dataset.check.split(':').map(Number);
    const b = day.blocks[bi];
    const ex = exByName.get(b.name);
    const logged = setsFor(b);
    const n = countFor(b);
    if (k < n) {
      // Un-check back down to k sets (removes anything logged beyond it too).
      await db.bulkDelete('sets', logged.slice(k).map(s => s.id));
    } else {
      const recs = [];
      for (let i = n; i <= k; i++) recs.push(courseSetRecord(b, ex, i, state.date));
      await db.bulkPut('sets', recs);
      // Doing a workout means you're in the class, even without a formal start.
      if (!prog.active && nextDayIndex(course, prog.days) !== -1) {
        await saveCourseProgress(courseId, {
          ...prog, active: true, finishedAt: null, startedAt: prog.startedAt || state.date,
        });
      }
      const nowDone = done - n + Math.max(n, k + 1);
      if (nowDone >= want) {
        restTimer.stop();
        const finishesClass = nextDayIndex(course, { ...prog.days, [dayIdx]: state.date }) === -1;
        toast(finishesClass
          ? `🏆 ${course.name} COMPLETE — every single workout. Incredible!`
          : `🎉 ${dayLabel(course, dayIdx)} done — great work!`);
      } else {
        restTimer.start(course.rest || S.restSeconds);
      }
    }
    rerender();
  });
}

// ---------------------------------------------------------------------------
// Rest timer

const restTimer = {
  endsAt: 0,
  interval: null,
  get running() { return this.endsAt > Date.now(); },
  label() { return '⏱ ' + timeToString(Math.max(0, Math.round((this.endsAt - Date.now()) / 1000))); },
  start(sec) {
    this.stop();
    this.endsAt = Date.now() + sec * 1000;
    this.interval = setInterval(() => this.tick(), 500);
    this.tick();
  },
  stop() {
    this.endsAt = 0;
    if (this.interval) { clearInterval(this.interval); this.interval = null; }
    document.getElementById('rest-pill')?.remove();
  },
  tick() {
    if (!this.running) {
      this.stop();
      try { navigator.vibrate?.([200, 100, 200]); } catch { /* not supported */ }
      toast('Rest over — go!');
      return;
    }
    let pill = document.getElementById('rest-pill');
    if (!pill) {
      pill = document.createElement('button');
      pill.id = 'rest-pill';
      pill.className = 'rest-pill';
      pill.onclick = () => this.stop();
      document.body.appendChild(pill);
    }
    pill.textContent = this.label() + '  ✕';
  },
};

// ---------------------------------------------------------------------------
// Import

async function applyImport(rows) {
  const stats = { imported: 0, duplicates: 0, newExercises: 0, newCategories: 0 };
  const categories = await db.getAll('categories');
  const exercises = await db.getAll('exercises');
  const catByName = new Map(categories.map(c => [c.nameLower, c]));
  const exByName = new Map(exercises.map(e => [e.nameLower, e]));

  // create missing categories, then missing exercises (typed from their rows)
  const rowsByExercise = new Map();
  for (const r of rows) {
    const k = r.exercise.toLowerCase();
    if (!rowsByExercise.has(k)) rowsByExercise.set(k, []);
    rowsByExercise.get(k).push(r);
  }
  for (const [exLower, exRows] of rowsByExercise) {
    if (exByName.has(exLower)) continue;
    const catLower = exRows[0].category.toLowerCase();
    let cat = catByName.get(catLower);
    if (!cat) {
      const id = await db.put('categories', { name: exRows[0].category, nameLower: catLower, sort: 50 });
      cat = { id, name: exRows[0].category, nameLower: catLower };
      catByName.set(catLower, cat);
      stats.newCategories++;
    }
    const rec = {
      name: exRows[0].exercise, nameLower: exLower,
      categoryId: cat.id, type: inferType(exRows),
    };
    rec.id = await db.put('exercises', rec);
    exByName.set(exLower, rec);
    stats.newExercises++;
  }

  // Level-tracking exercises store their conversion rule (levelFrom), so
  // rows straight out of FitNotes — where the level still hides in the
  // weight or distance column — convert automatically on every import.
  // Must happen before dedupe keys are computed so converted rows match
  // previously converted sets.
  rows = rows.map(r => {
    const ex = exByName.get(r.exercise.toLowerCase());
    if (ex && ex.type === 'intensity_time') return importIntensityRow(ex, r);
    return ex && LEVEL_TYPES.has(ex.type) && ex.levelFrom ? convertToLevel(ex.levelFrom, r) : r;
  });

  // multiset diff against existing sets so re-imports are idempotent
  const existing = await db.getAll('sets');
  const exById = new Map([...exByName.values()].map(e => [e.id, e]));
  const existingCounts = new Map();
  for (const s of existing) {
    const ex = exById.get(s.exerciseId);
    if (!ex) continue;
    const k = setKey(ex.nameLower, s);
    existingCounts.set(k, (existingCounts.get(k) || 0) + 1);
  }

  const toInsert = [];
  for (const r of rows) {
    const k = setKey(r.exercise.toLowerCase(), r);
    const have = existingCounts.get(k) || 0;
    if (have > 0) {
      existingCounts.set(k, have - 1);
      stats.duplicates++;
      continue;
    }
    toInsert.push({
      exerciseId: exByName.get(r.exercise.toLowerCase()).id,
      date: r.date,
      weight: r.weightKg,
      reps: r.reps,
      distance: r.distanceM,
      time: r.timeSec,
      level: r.level || 0,
      ...(r.intensity ? { intensity: r.intensity } : {}),
      comment: r.comment,
      seq: nextSeq(),
    });
  }
  await db.bulkPut('sets', toInsert);
  stats.imported = toInsert.length;
  return stats;
}

async function handleCSVImport(file) {
  const text = await file.text();
  const { rows, errors } = parseFitNotesCSV(text);
  if (!rows.length) {
    openModal(`<h3>Import failed</h3><p class="modal-body">${esc(errors[0] || 'No data rows found.')}</p>
      <div class="modal-actions"><button class="btn btn-primary" onclick="this.closest('.modal-backdrop').remove()">OK</button></div>`);
    return;
  }
  toast(`Importing ${rows.length} sets…`);
  const stats = await applyImport(rows);
  const { el } = openModal(`
    <h3>Import complete</h3>
    <p class="modal-body">
      ${stats.imported} sets imported<br>
      ${stats.duplicates} duplicates skipped<br>
      ${stats.newExercises} new exercises · ${stats.newCategories} new categories
      ${errors.length ? `<br><br>${errors.length} rows skipped:<br><small>${esc(errors.slice(0, 5).join('\n'))}</small>` : ''}
    </p>
    <div class="modal-actions"><button class="btn btn-primary" data-act="ok">Done</button></div>`);
  el.querySelector('[data-act=ok]').onclick = () => { el.parentElement.remove(); rerender(); };
}

// Import a .fitnotes backup (SQLite database): logged sets (deduped against
// prior CSV imports), exercise notes, and routines.
async function handleFitNotesDBImport(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!looksLikeSQLite(bytes)) {
    toast('Not a .fitnotes backup (not an SQLite file)');
    return;
  }
  toast('Reading backup…');
  let parsed;
  try {
    const SQL = await loadSqlJs();
    const sdb = new SQL.Database(bytes);
    try { parsed = parseFitNotesDB(sdb); } finally { sdb.close(); }
  } catch (e) {
    openModal(`<h3>Import failed</h3><p class="modal-body">${esc(e.message)}</p>
      <div class="modal-actions"><button class="btn btn-primary" onclick="this.closest('.modal-backdrop').remove()">OK</button></div>`);
    return;
  }

  const stats = await applyImport(parsed.rows);

  // exercise notes — never overwrite a note already written in this app
  let notesApplied = 0;
  for (const ex of await db.getAll('exercises')) {
    const n = parsed.exerciseNotes.get(ex.nameLower);
    if (n && !ex.notes) {
      await db.put('exercises', { ...ex, notes: n });
      notesApplied++;
    }
  }

  // routines — skip ones whose name already exists; create any exercises a
  // routine references that have no logged sets (they exist only as
  // definitions in the backup)
  let routinesAdded = 0;
  const haveRoutines = new Set((await db.getAll('routines')).map(r => r.name.toLowerCase()));
  const backupCategory = new Map(parsed.allExercises.map(e => [e.name.toLowerCase(), e.category]));
  const cats = await db.getAll('categories');
  const catByName = new Map(cats.map(c => [c.nameLower, c]));
  const exByName = new Map((await db.getAll('exercises')).map(e => [e.nameLower, e]));
  for (const r of parsed.routines) {
    if (haveRoutines.has(r.name.toLowerCase())) continue;
    const items = [];
    for (const entry of r.exercises) {
      const name = entry.name;
      const key = name.toLowerCase();
      let ex = exByName.get(key);
      if (!ex) {
        const catName = backupCategory.get(key) || 'Other';
        let cat = catByName.get(catName.toLowerCase());
        if (!cat) {
          const id = await db.put('categories', { name: catName, nameLower: catName.toLowerCase(), sort: 50 });
          cat = { id, name: catName, nameLower: catName.toLowerCase() };
          catByName.set(cat.nameLower, cat);
        }
        ex = { name, nameLower: key, categoryId: cat.id, type: 'weight_reps' };
        ex.id = await db.put('exercises', ex);
        exByName.set(key, ex);
      }
      if (!items.some(it => it.exerciseId === ex.id)) {
        // sets: 0 means the backup had no template sets for this exercise
        items.push({ exerciseId: ex.id, sets: Math.max(1, entry.sets || DEFAULT_SETS) });
      }
    }
    if (items.length) {
      await db.put('routines', { name: r.name, items });
      routinesAdded++;
    }
  }

  const { el } = openModal(`
    <h3>Backup imported</h3>
    <p class="modal-body">
      ${stats.imported} sets imported · ${stats.duplicates} duplicates skipped<br>
      ${stats.newExercises} new exercises · ${stats.newCategories} new categories<br>
      ${notesApplied} exercise notes · ${routinesAdded} routines
    </p>
    <div class="modal-actions"><button class="btn btn-primary" data-act="ok">Done</button></div>`);
  el.querySelector('[data-act=ok]').onclick = () => { el.parentElement.remove(); rerender(); };
}

async function handleJSONRestore(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    toast('Not a valid backup file');
    return;
  }
  if (data.app !== 'workout-log' || !Array.isArray(data.sets)) {
    toast('Not a valid backup file');
    return;
  }
  const ok = await confirmDialog({
    title: 'Restore backup?',
    body: `This replaces ALL current data with the backup from ${data.exportedAt?.slice(0, 10) || 'unknown date'} (${data.sets.length} sets). This cannot be undone.`,
    okLabel: 'Replace everything', danger: true,
  });
  if (!ok) return;
  await db.clearStore('sets');
  await db.clearStore('exercises');
  await db.clearStore('categories');
  await db.clearStore('routines');
  await db.bulkPut('categories', data.categories || []);
  await db.bulkPut('exercises', data.exercises || []);
  await db.bulkPut('sets', data.sets);
  await db.bulkPut('routines', data.routines || []);
  if (data.settings) {
    for (const k of ['unit', 'weightIncrement', 'restSeconds', 'autoBackup', 'courseProgress']) {
      if (data.settings[k] !== undefined) await setSetting(k, data.settings[k]);
    }
  }
  toast('Backup restored');
  rerender();
}

// ---------------------------------------------------------------------------
// Settings screen

async function renderSettings() {
  const setCount = (await db.getAll('sets')).length;
  let persisted = false;
  try { persisted = await navigator.storage?.persisted?.() || false; } catch { /* n/a */ }

  const seg = (id, options, current) => `
    <div class="seg" id="${id}">
      ${options.map(([v, label]) =>
        `<button class="seg-btn ${String(current) === String(v) ? 'seg-active' : ''}" data-val="${v}">${label}</button>`).join('')}
    </div>`;

  $app().innerHTML = `
    ${header({ title: 'Settings', showBack: true })}
    <main class="content settings">
      <div class="settings-section">Preferences</div>
      <div class="setting-row"><span>Weight unit</span>${seg('seg-unit', [['lbs', 'lbs'], ['kg', 'kg']], S.unit)}</div>
      <div class="setting-row"><span>Weight increment</span>
        <input type="number" inputmode="decimal" step="any" min="0.5" id="set-inc" class="text-input num-input" value="${S.weightIncrement}"></div>
      <div class="setting-row"><span>Rest timer (seconds)</span>
        <input type="number" inputmode="numeric" step="5" min="0" id="set-rest" class="text-input num-input" value="${S.restSeconds}"></div>

      <div class="settings-section">Backup</div>
      <div class="setting-row"><span>Backup reminder</span>
        ${seg('seg-backup', [['off', 'Off'], ['daily', 'Daily'], ['weekly', 'Weekly']], S.autoBackup)}</div>
      <p class="setting-note">When a backup is due you'll get a one-tap banner on the log screen.
        Last backup: ${S.lastBackupAt ? new Date(S.lastBackupAt).toLocaleDateString() : 'never'}.</p>
      <button class="btn btn-primary btn-block" id="backup-download">⬇ Download backup (JSON)</button>
      ${exporter.canShareFiles() ? '<button class="btn btn-ghost btn-block" id="backup-share">📤 Share backup (Drive, email…)</button>' : ''}
      <button class="btn btn-ghost btn-block" id="export-csv">⬇ Export CSV (FitNotes format)</button>

      <div class="settings-section">Import</div>
      <button class="btn btn-ghost btn-block" id="import-csv-btn">Import FitNotes CSV export</button>
      <button class="btn btn-ghost btn-block" id="import-db-btn">Import .fitnotes backup (sets, notes, routines)</button>
      <button class="btn btn-ghost btn-block" id="restore-json-btn">Restore JSON backup</button>
      <p class="setting-note">In FitNotes: Settings → Data Management → Export Workout Data (CSV), then open the file here. Re-importing is safe — duplicates are skipped.</p>

      <div class="settings-section">Data</div>
      <p class="setting-note">${setCount} sets stored on this device.
        Persistent storage: ${persisted ? 'granted ✓' : 'not granted (install the app to your home screen to protect data)'}.</p>
      <button class="btn btn-danger btn-block" id="delete-all">Delete all data</button>
      <p class="setting-note center">Workout Log v${APP_VERSION}</p>
      <input type="file" id="file-csv" accept=".csv,text/csv" class="visually-hidden">
      <input type="file" id="file-db" class="visually-hidden">
      <input type="file" id="file-json" accept=".json,application/json,.txt,text/plain" class="visually-hidden">
    </main>`;

  const root = $app();
  wireHeader(root);

  const wireSeg = (id, key, parse = v => v) => {
    root.querySelectorAll(`#${id} .seg-btn`).forEach(b => b.onclick = async () => {
      await setSetting(key, parse(b.dataset.val));
      rerender();
    });
  };
  wireSeg('seg-unit', 'unit');
  wireSeg('seg-backup', 'autoBackup');
  root.querySelector('#set-inc').onchange = e => setSetting('weightIncrement', parseFloat(e.target.value) || 5);
  root.querySelector('#set-rest').onchange = e => setSetting('restSeconds', parseInt(e.target.value, 10) || 0);

  root.querySelector('#backup-download').onclick = doBackupDownload;
  root.querySelector('#backup-share')?.addEventListener('click', doBackupShare);
  root.querySelector('#export-csv').onclick = doExportCSV;

  const fileCsv = root.querySelector('#file-csv');
  const fileDb = root.querySelector('#file-db');
  const fileJson = root.querySelector('#file-json');
  root.querySelector('#import-csv-btn').onclick = () => fileCsv.click();
  root.querySelector('#import-db-btn').onclick = () => fileDb.click();
  root.querySelector('#restore-json-btn').onclick = () => fileJson.click();
  fileCsv.onchange = () => { if (fileCsv.files[0]) handleCSVImport(fileCsv.files[0]); fileCsv.value = ''; };
  fileDb.onchange = () => { if (fileDb.files[0]) handleFitNotesDBImport(fileDb.files[0]); fileDb.value = ''; };
  fileJson.onchange = () => { if (fileJson.files[0]) handleJSONRestore(fileJson.files[0]); fileJson.value = ''; };

  root.querySelector('#delete-all').onclick = async () => {
    const once = await confirmDialog({
      title: 'Delete all data?',
      body: `This permanently deletes all ${setCount} sets, exercises and categories on this device.`,
      okLabel: 'Delete', danger: true,
    });
    if (!once) return;
    const twice = await confirmDialog({
      title: 'Are you absolutely sure?',
      body: 'There is no undo. Consider downloading a backup first.',
      okLabel: 'Yes, delete everything', danger: true,
    });
    if (!twice) return;
    await db.clearStore('sets');
    await db.clearStore('exercises');
    await db.clearStore('categories');
    await db.clearStore('routines');
    await setSetting('courseProgress', {});
    await setSetting('seeded', false);
    await seedIfNeeded();
    toast('All data deleted');
    rerender();
  };
}

// ---------------------------------------------------------------------------
// Service worker registration + update toast

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('./sw.js').then(reg => {
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      nw?.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) {
          const root = document.getElementById('toast-root');
          const t = document.createElement('div');
          t.className = 'toast toast-action';
          t.innerHTML = 'Update ready <button class="btn btn-small btn-primary">Reload</button>';
          t.querySelector('button').onclick = () => {
            nw.postMessage({ type: 'SKIP_WAITING' });
            setTimeout(() => location.reload(), 150);
          };
          root.appendChild(t);
        }
      });
    });
  }).catch(() => { /* offline first load — fine */ });
}

// ---------------------------------------------------------------------------
// Boot

async function main() {
  await db.openDB();
  await loadSettings();
  await seedIfNeeded();
  state.stack = [renderHome];
  await renderHome();
  registerSW();
}

main().catch(err => {
  document.getElementById('app').innerHTML =
    `<div class="empty-state"><p>Failed to start: ${esc(err.message)}</p></div>`;
  console.error(err);
});
