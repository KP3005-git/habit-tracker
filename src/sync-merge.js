import { isFitness, isObject, isText, validCategory, validHabit, validLog, validMetadata } from './backup.js';
import { canonicalTimestamp, isTimestamp, nextTimestamp, recordTime } from './record-time.js';
import { defaultIdentity } from './state.js';

const collections = { habit: 'habits', category: 'customCategories', log: 'logs' };
const fields = {
  habit: ['name', 'type', 'category', 'schedule', 'createdOn', 'archivedOn'],
  category: ['name', 'color', 'archivedOn'],
  log: ['habitId', 'date', 'kind', 'loggedAt', 'category'],
  identity: ['line'],
};
const validators = {
  habit: (record) => validHabit(record) && !isFitness(record.category) && !isFitness(record.name),
  category: validCategory,
  log: (record) => validLog(record) && !isFitness(record.category),
  identity: (record) => record.id === 'identity' && typeof record.line === 'string',
};

export const recordKey = ({ kind, id }) => JSON.stringify([kind, id]);

function pickData(kind, source) {
  return Object.fromEntries(fields[kind].filter((field) => Object.hasOwn(source, field))
    .map((field) => [field, source[field]]));
}

function toWire(kind, record) {
  const { id, deletedAt } = record;
  return {
    kind, id, updatedAt: recordTime(record),
    ...(deletedAt ? { deletedAt: canonicalTimestamp(deletedAt) } : {}), data: pickData(kind, record),
  };
}

function fromWire(record) {
  const { id, updatedAt, deletedAt, data } = record;
  return { ...data, id, updatedAt, ...(deletedAt ? { deletedAt } : {}) };
}

function cleanRecord(record) {
  if (!isObject(record) || typeof record.kind !== 'string' || !Object.hasOwn(fields, record.kind) ||
    !isText(record.id) || record.id.length > 512 || !isObject(record.data) ||
    !isTimestamp(record.updatedAt) || !validMetadata(record)) return null;
  const { kind, id, updatedAt, deletedAt } = record;
  const data = pickData(kind, record.data);
  if (!validators[kind]({ ...data, id })) return null;
  return {
    kind, id, updatedAt: canonicalTimestamp(updatedAt),
    ...(deletedAt ? { deletedAt: canonicalTimestamp(deletedAt) } : {}), data,
  };
}

function identityRecord(state) {
  return { ...state.identity, id: 'identity', line: state.identity?.line ?? state.settings.identityLine };
}

export function syncRecords(state) {
  const records = Object.entries(collections).flatMap(([kind, field]) =>
    (state[field] ?? []).map((record) => toWire(kind, record)));
  if (state.identity || state.settings.identityLine !== defaultIdentity)
    records.push(toWire('identity', identityRecord(state)));
  const habitIds = new Set(records.filter((record) => record.kind === 'habit' && cleanRecord(record))
    .map(({ id }) => id));
  return records.map(cleanRecord).filter((record) => record &&
    (record.kind !== 'log' || habitIds.has(record.data.habitId)));
}

// Code.gs uses the same comparison, including the array's field order.
export function recordVersion({ kind, updatedAt, deletedAt, data }) {
  return JSON.stringify([updatedAt, deletedAt ? 0 : 1, deletedAt ?? '', fields[kind].map((field) => data[field]),
    fields[kind].map((field) => Object.hasOwn(data, field))]);
}

function earlierLog(a, b) {
  const difference = Date.parse(a.loggedAt) - Date.parse(b.loggedAt);
  return difference < 0 || (difference === 0 && a.id < b.id);
}

export function mergeRecords(state, pulled) {
  const maps = Object.fromEntries(Object.entries(collections).map(([kind, field]) =>
    [kind, new Map((state[field] ?? []).map((record) => [record.id, record]))]));
  const localIdentity = identityRecord(state);
  maps.identity = new Map();
  if (state.identity || localIdentity.line !== defaultIdentity) maps.identity.set('identity', localIdentity);

  const valid = pulled.map(cleanRecord).filter(Boolean);
  for (const kind of ['category', 'habit', 'identity', 'log']) {
    for (const incoming of valid) {
      if (incoming.kind !== kind) continue;
      if (kind === 'log') {
        const habit = maps.habit.get(incoming.data.habitId);
        if (!habit || !validators.habit(habit)) continue;
      }
      const current = maps[kind].get(incoming.id);
      if (current && recordVersion(incoming) <= recordVersion(toWire(kind, current))) continue;
      maps[kind].set(incoming.id, fromWire(incoming));
    }
  }

  const completions = new Map();
  for (const log of maps.log.values()) {
    if (log.deletedAt || log.kind !== 'done') continue;
    const slot = JSON.stringify([log.habitId, log.date]);
    const previous = completions.get(slot);
    if (!previous || earlierLog(log, previous)) completions.set(slot, log);
  }
  for (const log of maps.log.values()) {
    if (log.deletedAt || log.kind !== 'done') continue;
    if (completions.get(JSON.stringify([log.habitId, log.date])) === log) continue;
    const updatedAt = nextTimestamp(0, log);
    maps.log.set(log.id, { ...log, updatedAt, deletedAt: updatedAt });
  }

  let next = state;
  for (const [kind, field] of Object.entries(collections)) {
    const records = [...maps[kind].values()];
    const previous = state[field] ?? [];
    if (records.length !== previous.length || records.some((record, index) => previous[index] !== record))
      next = { ...next, [field]: records };
  }
  const { line, updatedAt, deletedAt } = maps.identity.get('identity') ?? localIdentity;
  const identityLine = deletedAt ? defaultIdentity : line;
  if (identityLine !== state.settings.identityLine ||
    updatedAt !== state.identity?.updatedAt || deletedAt !== state.identity?.deletedAt) {
    // Retain a deleted identity's data for the same wire version on both devices.
    next = { ...next, settings: { ...state.settings, identityLine },
      identity: { updatedAt, ...(deletedAt ? { deletedAt, line } : {}) } };
  }
  return next;
}
