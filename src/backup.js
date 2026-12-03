import { categoryPalette, selectableCategories } from './categories.js';
import { isDate, isTimestamp, nextTimestamp, recordTime } from './record-time.js';
import { modes } from './theme.js';

export const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
export const isText = (value) => typeof value === 'string' && value.trim().length > 0;
const isArchiveDate = (value) => value === null || isDate(value);
const within = (value, limit) => Number.isFinite(value) && Math.abs(value) <= limit;
export const isFitness = (value) => typeof value === 'string' &&
  ['fitness', 'gym'].includes(value.trim().toLowerCase());

export function validMetadata(record) {
  return (!Object.hasOwn(record, 'updatedAt') || isTimestamp(record.updatedAt)) &&
    (!Object.hasOwn(record, 'deletedAt') ||
      (isTimestamp(record.deletedAt) && isTimestamp(record.updatedAt) && Date.parse(record.deletedAt) <= Date.parse(record.updatedAt)));
}

function recordsValid(records, validRecord) {
  return Array.isArray(records) && records.every((record) =>
    isObject(record) && isText(record.id) && validMetadata(record) && validRecord(record)) &&
    new Set(records.map(({ id }) => id)).size === records.length;
}

const reservedIds = [...selectableCategories({}).map(({ id }) => id), 'fitness', 'gym', 'weed', 'other'];

export const validCategory = (category) =>
  !reservedIds.includes(category.id) && !isFitness(category.id) && isText(category.name) &&
  !isFitness(category.name) && categoryPalette.some(({ color }) => color === category.color) &&
  isArchiveDate(category.archivedOn);

// Unknown historical category IDs still render with the existing fallback color.
export const validHabit = (habit) =>
  isText(habit.name) && isDate(habit.createdOn) && isArchiveDate(habit.archivedOn) &&
  habit.schedule === 'daily' && ((habit.type === 'good' && isText(habit.category)) ||
    (habit.type === 'weed' && habit.category === null));

export function validLog(log) {
  if (!isText(log.habitId) || !isDate(log.date) || typeof log.loggedAt !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T/.test(log.loggedAt) || !isDate(log.loggedAt.slice(0, 10)) ||
    !Number.isFinite(Date.parse(log.loggedAt))) return false;
  if (log.kind === 'noted') return log.category == null;
  return log.kind === 'done' && (log.category == null || isText(log.category));
}

function settingsValid(settings) {
  return isObject(settings) && typeof settings.identityLine === 'string' &&
    modes.includes(settings.theme) && isObject(settings.location) &&
    within(settings.location.latitude, 90) && within(settings.location.longitude, 180) &&
    (!Object.hasOwn(settings, 'firstRunPending') || typeof settings.firstRunPending === 'boolean');
}

function documentValid({ settings, customCategories, habits, logs, identity }) {
  if (!settingsValid(settings) || (identity !== undefined && (!isObject(identity) || !validMetadata(identity))) ||
    !recordsValid(customCategories, validCategory) || !recordsValid(habits, validHabit)) return false;

  const habitIds = new Set(habits.map(({ id }) => id));
  const completions = new Set();
  return recordsValid(logs, (log) => {
    if (!habitIds.has(log.habitId) || !validLog(log)) return false;
    if (log.deletedAt || log.kind !== 'done') return true;
    const slot = JSON.stringify([log.habitId, log.date]);
    if (completions.has(slot)) return false;
    completions.add(slot);
    return true;
  });
}

function backupDocument({ schemaVersion, settings, customCategories = [], habits, logs, identity }) {
  const { identityLine, theme, location, firstRunPending } = settings;
  return { schemaVersion, settings: { identityLine, theme, location, firstRunPending },
    customCategories, habits, logs, ...(identity ? { identity } : {}) };
}

export function serializeBackup(state) {
  return JSON.stringify(backupDocument(state), null, 2) + '\n';
}

export function parseBackup(text) {
  const backup = JSON.parse(text);
  if (!isObject(backup) || backup.schemaVersion !== 1) throw new Error('Expected a version 1 backup.');
  if (!Object.hasOwn(backup, 'customCategories')) backup.customCategories = [];
  if (!documentValid(backup)) throw new Error('Invalid habit tracker backup.');
  const document = backupDocument(backup);
  if (!Object.hasOwn(backup.settings, 'firstRunPending')) delete document.settings.firstRunPending;
  return document;
}

export function restoreBackup(current, backup, now) {
  const restored = { ...backup, settings: { ...backup.settings, firstRunPending: false } };
  for (const field of ['customCategories', 'habits', 'logs']) {
    const previous = new Map((current[field] ?? []).map((record) => [record.id, record]));
    restored[field] = backup[field].map((record) => {
      const old = previous.get(record.id);
      previous.delete(record.id);
      const updatedAt = nextTimestamp(new Date(Math.max(+now, Date.parse(recordTime(record)))), old);
      return { ...record, updatedAt };
    });
    for (const record of previous.values()) {
      if (record.deletedAt) {
        restored[field].push(record);
      } else {
        const updatedAt = nextTimestamp(now, record);
        restored[field].push({ ...record, updatedAt, deletedAt: updatedAt });
      }
    }
  }
  const updatedAt = nextTimestamp(
    new Date(Math.max(+now, Date.parse(recordTime(backup.identity ?? {})))), current.identity);
  restored.identity = { ...backup.identity, updatedAt };
  return restored;
}
