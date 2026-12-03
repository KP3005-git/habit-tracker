import assert from 'node:assert/strict';
import test from 'node:test';
import { parseBackup, restoreBackup, serializeBackup } from '../src/backup.js';
import { changeLog } from '../src/habits.js';
import { saveHabit, saveIdentity } from '../src/setup.js';
import { createEmptyState } from '../src/state.js';
import { mergeRecords, syncRecords } from '../src/sync-merge.js';

const time = new Date('2026-12-01T17:00:00.000Z');
const later = new Date(+time + 1000);
const date = '2026-12-01';
const base = saveHabit(saveHabit(createEmptyState(), {
  name: 'Read', type: 'good', category: 'learning',
}, time, 'read'), { name: 'Scroll', type: 'weed' }, time, 'scroll');
const record = (state, id) => syncRecords(state).find((item) => item.id === id);
const live = (state) => state.logs.filter((log) => !log.deletedAt);

test('newest record wins independently while local settings stay device-local', () => {
  const local = saveIdentity(base, 'Local identity', time);
  const remote = saveIdentity(saveHabit(base, {
    name: 'Read a page', type: 'good', category: 'learning',
  }, later, 'unused', 'read'), 'New identity', later);
  remote.settings.theme = 'night';
  remote.settings.location = { latitude: 0, longitude: 0 };
  const merged = mergeRecords(local, syncRecords(remote));
  assert.equal(merged.habits[0].name, 'Read a page');
  assert.equal(merged.settings.identityLine, 'New identity');
  assert.equal(merged.settings.theme, local.settings.theme);
  assert.deepEqual(merged.settings.location, local.settings.location);
  assert.equal(mergeRecords(merged, syncRecords(local)), merged);
});

test('ties use a deterministic data comparison and a live log wins a deletion tie', () => {
  const a = saveIdentity(base, 'A', time);
  const z = saveIdentity(base, 'Z', time);
  assert.equal(mergeRecords(a, syncRecords(z)).settings.identityLine, 'Z');
  assert.equal(mergeRecords(z, syncRecords(a)), z);
  const logged = changeLog(base, 'read', 'done', time, 'done');
  const wire = record(logged, 'done');
  assert.equal(mergeRecords(logged, [{ ...wire, deletedAt: wire.updatedAt }]), logged);
});

test('a tombstone can remove an older log but never a newer log of the same ID', () => {
  const logged = changeLog(base, 'read', 'done', time, 'done');
  const undone = changeLog(logged, 'read', 'done', time, 'unused');
  const tombstone = record(undone, 'done');
  assert.deepEqual(live(mergeRecords(logged, [tombstone])), []);
  const newer = { ...record(logged, 'done'), updatedAt: later.toISOString() };
  const revived = mergeRecords(undone, [newer]);
  assert.equal(live(revived)[0].id, 'done');
  assert.equal(mergeRecords(revived, [tombstone]), revived);
});

test('independent completions converge on the earliest log and a stable duplicate tombstone', () => {
  const a = changeLog(base, 'read', 'done', time, 'earliest');
  const b = changeLog(base, 'read', 'done', later, 'latest');
  const ab = mergeRecords(a, syncRecords(b));
  const ba = mergeRecords(b, syncRecords(a));
  assert.deepEqual(live(ab).map(({ id }) => id), ['earliest']);
  assert.deepEqual(live(ba), live(ab));
  assert.deepEqual(record(ab, 'latest'), record(ba, 'latest'));
  assert.ok(record(ab, 'latest').updatedAt > record(b, 'latest').updatedAt);
  assert.equal(mergeRecords(ab, syncRecords(ba)), ab);
  assert.equal(mergeRecords(ba, syncRecords(ab)), ba);
});

test('independent weed notes both count and undo removes the latest by log time', () => {
  const a = changeLog(base, 'scroll', 'note', later, 'newer');
  const b = changeLog(base, 'scroll', 'note', time, 'older');
  const merged = mergeRecords(a, syncRecords(b));
  assert.deepEqual(live(merged).map(({ id }) => id), ['newer', 'older']);
  assert.equal(mergeRecords(merged, syncRecords(b)), merged);
  assert.deepEqual(live(changeLog(merged, 'scroll', 'undo', later, 'unused'))
    .map(({ id }) => id), ['older']);
});

test('old version 1 backups round-trip unchanged and use legacy record times', () => {
  const old = changeLog(base, 'read', 'done', time, 'done');
  for (const row of [...old.habits, ...old.logs]) delete row.updatedAt;
  old.settings.identityLine = 'Old identity';
  assert.deepEqual(parseBackup(serializeBackup(old)), old);
  assert.equal(record(old, 'read').updatedAt, date + 'T00:00:00.000Z');
  assert.equal(record(old, 'done').updatedAt, time.toISOString());
  assert.equal(record(old, 'identity').updatedAt, '1970-01-01T00:00:00.000Z');
  assert.equal(mergeRecords(createEmptyState(), syncRecords(old)).settings.identityLine, 'Old identity');
  assert.equal(mergeRecords(old, syncRecords(old)), old);
});

test('backup restore revises imported data and tombstones removed records', () => {
  const logged = changeLog(base, 'read', 'done', time, 'done');
  const restored = restoreBackup(logged, createEmptyState(), later);
  assert.deepEqual(live(restored), []);
  assert.ok(restored.habits.every(({ deletedAt }) => deletedAt === later.toISOString()));
  assert.equal(restored.logs[0].deletedAt, later.toISOString());
  assert.equal(restored.identity.updatedAt, later.toISOString());
  assert.deepEqual(parseBackup(serializeBackup(restored)), restored);
  const reimported = restoreBackup(restored, logged, later);
  assert.ok(reimported.logs[0].updatedAt > restored.logs[0].updatedAt);
  assert.equal(live(reimported).length, 1);
});

test('reject Fitness and Gym categories and habits, invalid dates and orphan logs', () => {
  const done = record(changeLog(base, 'read', 'done', time, 'done'), 'done');
  const read = record(base, 'read');
  const badges = [' Fitness ', 'gYm'].map((name, index) => ({
    kind: 'category', id: 'bad-' + index, updatedAt: time.toISOString(),
    data: { name, color: '#315FA8', archivedOn: null },
  }));
  assert.equal(mergeRecords(base, [null, ...badges,
    { ...read, id: 'fitness-habit', data: { ...read.data, category: 'fitness' } },
    { ...read, id: 'gym-habit', data: { ...read.data, name: 'Gym' } },
    { ...read, data: { ...read.data, createdOn: '2026-02-31' } },
    { ...done, data: { ...done.data, habitId: 'missing' } },
    { ...done, data: { ...done.data, date: '2026-04-31' } },
    { ...done, data: { ...done.data, category: 'gym' } },
  ]), base);
});
