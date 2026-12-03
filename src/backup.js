import { categoryPalette, selectableCategories } from './categories.js';
import { modes } from './theme.js';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isText = (value) => typeof value === 'string' && value.trim().length > 0;
const isDate = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
const isArchiveDate = (value) => value === null || isDate(value);
const within = (value, limit) => Number.isFinite(value) && Math.abs(value) <= limit;

function recordsValid(records, validRecord) {
  return Array.isArray(records) && records.every((record) =>
    isObject(record) && isText(record.id) && validRecord(record)) &&
    new Set(records.map(({ id }) => id)).size === records.length;
}

function settingsValid(settings) {
  return isObject(settings) && typeof settings.identityLine === 'string' &&
    modes.includes(settings.theme) && isObject(settings.location) &&
    within(settings.location.latitude, 90) && within(settings.location.longitude, 180) &&
    (!Object.hasOwn(settings, 'firstRunPending') || typeof settings.firstRunPending === 'boolean');
}

function documentValid({ settings, customCategories, habits, logs }) {
  const builtIns = selectableCategories({}).map(({ id }) => id);
  const reservedIds = [...builtIns, 'fitness', 'gym', 'weed', 'other'];
  if (!settingsValid(settings) || !recordsValid(customCategories, (category) =>
    !reservedIds.includes(category.id) && isText(category.name) &&
    !['fitness', 'gym'].includes(category.name.trim().toLowerCase()) &&
    categoryPalette.some(({ color }) => color === category.color) && isArchiveDate(category.archivedOn))) {
    return false;
  }
  // Unknown historical category IDs still render with the existing fallback color.
  if (!recordsValid(habits, (habit) =>
    isText(habit.name) && isDate(habit.createdOn) && isArchiveDate(habit.archivedOn) &&
    habit.schedule === 'daily' && (
      (habit.type === 'good' && isText(habit.category)) ||
      (habit.type === 'weed' && habit.category === null)
    ))) return false;

  const habitIds = new Set(habits.map(({ id }) => id));
  const completions = new Map();
  return recordsValid(logs, (log) => {
    if (!habitIds.has(log.habitId) || !isDate(log.date) ||
      typeof log.loggedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(log.loggedAt) ||
      !Number.isFinite(Date.parse(log.loggedAt))) return false;
    if (log.kind === 'noted') return log.category == null;
    if (log.kind !== 'done' || (log.category != null && !isText(log.category))) return false;
    // A habit can change type, so historical logs can contain both kinds.
    const dates = completions.get(log.habitId) ?? new Set();
    if (dates.has(log.date)) return false;
    dates.add(log.date);
    completions.set(log.habitId, dates);
    return true;
  });
}

export function serializeBackup(state) {
  return JSON.stringify({ ...state, customCategories: state.customCategories ?? [] }, null, 2) + '\n';
}

export function parseBackup(text) {
  const backup = JSON.parse(text);
  if (!isObject(backup) || backup.schemaVersion !== 1) throw new Error('Expected a version 1 backup.');
  if (!Object.hasOwn(backup, 'customCategories')) backup.customCategories = [];
  if (!documentValid(backup)) throw new Error('Invalid habit tracker backup.');
  return backup;
}
