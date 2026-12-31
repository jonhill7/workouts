// Building export files (FitNotes-compatible CSV, JSON backup) and getting
// them off the device (download / Android share sheet).

import {
  KG_PER_LB, timeToString, LEVEL_TYPES, LEVEL_SOURCES, DEFAULT_LEVEL_SOURCE,
} from './importer.js';
import { tagComment } from './intensity.js';

function csvField(v) {
  const s = String(v ?? '');
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

// FitNotes-compatible workout CSV (new-format header, so FitNotes itself and
// this app can both re-import it).
export function buildCSV({ sets, exercises, categories, unit }) {
  const exById = new Map(exercises.map(e => [e.id, e]));
  const catById = new Map(categories.map(c => [c.id, c]));
  const lines = ['Date,Exercise,Category,Weight,Weight Unit,Reps,Distance,Distance Unit,Time,Comment'];
  const sorted = [...sets].sort((a, b) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : (a.seq ?? 0) - (b.seq ?? 0));
  for (const s of sorted) {
    const ex = exById.get(s.exerciseId);
    if (!ex) continue;
    const cat = catById.get(ex.categoryId);
    let weight = unit === 'lbs' ? round2(s.weight / KG_PER_LB) : round2(s.weight);
    let weightUnit = weight ? unit : '';
    const hasDist = s.distance > 0;
    let dist = hasDist ? (unit === 'lbs' ? round2(s.distance / 1609.344) : round2(s.distance / 1000)) : '';
    let distUnit = hasDist ? (unit === 'lbs' ? 'miles' : 'km') : '';
    // Level-tracking exercises: FitNotes has no level column, so the level
    // goes out through the same proxy field its FitNotes data used. Importing
    // this file back converts it to a level again (see convertToLevel).
    // Intensity / Time exercises converted from a level type keep the level
    // on each set; it goes out the same way.
    const levelOut = LEVEL_TYPES.has(ex.type) || (ex.type === 'intensity_time' && s.level > 0 && LEVEL_SOURCES[ex.levelFrom]);
    if (levelOut) {
      const src = LEVEL_SOURCES[ex.levelFrom] || LEVEL_SOURCES[DEFAULT_LEVEL_SOURCE[ex.type]];
      const lvl = s.level > 0 ? s.level : '';
      if (src.field === 'weight') {
        weight = lvl;
        weightUnit = lvl === '' ? '' : src.unit;
      } else {
        dist = lvl;
        distUnit = lvl === '' ? '' : src.unit;
      }
    }
    lines.push([
      s.date,
      csvField(ex.name),
      csvField(cat ? cat.name : 'Other'),
      weight || '',
      weightUnit,
      s.reps || '',
      dist,
      distUnit,
      s.time > 0 ? timeToString(s.time) : '',
      // FitNotes has no intensity column: it rides in the comment ("[Hard] …").
      csvField(ex.type === 'intensity_time' ? tagComment(s.intensity, s.comment) : (s.comment || '')),
    ].join(','));
  }
  return lines.join('\r\n') + '\r\n';
}

export function buildJSONBackup({ categories, exercises, sets, routines, settings, appVersion }) {
  return JSON.stringify({
    app: 'workout-log',
    format: 2,
    appVersion,
    exportedAt: new Date().toISOString(),
    settings,
    categories,
    exercises,
    sets,
    routines: routines || [],
  });
}

export function download(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// Chrome only lets navigator.share() hand over files whose extension is on a
// short allowlist (images, audio, video, .pdf, .txt, .csv, …). .json is not on
// it, so sharing a .json file fails with "NotAllowedError: Permission denied".
// Shared backups therefore go out as plain text with a .txt extension; the
// content is still the same JSON and Restore accepts it.
export const SHARE_MIME = 'text/plain';
export function shareableName(filename) {
  return filename.endsWith('.txt') ? filename : `${filename}.txt`;
}

export function canShareFiles() {
  try {
    const f = new File(['x'], 'x.json.txt', { type: SHARE_MIME });
    return !!(navigator.canShare && navigator.canShare({ files: [f] }));
  } catch {
    return false;
  }
}

// Opens the Android share sheet — the route to Google Drive / Gmail backups.
export async function shareFile(filename, content) {
  const file = new File([content], shareableName(filename), { type: SHARE_MIME });
  await navigator.share({ files: [file], title: filename });
}

export function dateStamp() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
