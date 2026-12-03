import assert from 'node:assert/strict';
import test from 'node:test';
import { changeLog, isActiveHabit, todayKey } from '../src/habits.js';
import { monthWeeks } from '../src/month.js';
import { seedState } from '../src/seed.js';
import { archiveHabit, saveHabit, saveIdentity } from '../src/setup.js';

const now = new Date('2026-12-02T02:00:00Z');
const today = todayKey(now);
const seeded = seedState(now);
const draft = { name: '  Write a sentence  ', type: 'good', category: 'learning' };
const add = (fields = draft) => saveHabit(seeded, fields, now, 'new');
const marksOn = (state, date) => monthWeeks(date.slice(0, 7), state, today)
  .flat().find((cell) => cell?.date === date).marks;

test('create a trimmed good habit on the Fort Wayne date with no logs', () => {
  const next = add();
  assert.deepEqual(next.habits.at(-1), {
    id: 'new', name: 'Write a sentence', type: 'good', category: 'learning',
    schedule: 'daily', createdOn: '2026-12-01', archivedOn: null, updatedAt: now.toISOString(),
  });
  assert.equal(next.schemaVersion, 1);
  assert.equal(next.logs, seeded.logs);
  assert.deepEqual(marksOn(next, today), marksOn(seeded, today));
});

test('create an active weed with a null category', () => {
  const weed = add({ ...draft, type: 'weed' }).habits.at(-1);
  assert.equal(weed.type, 'weed');
  assert.equal(weed.category, null);
  assert.equal(isActiveHabit(weed, today), true);
});

test('reject a whitespace-only name', () => {
  assert.throws(() => add({ ...draft, name: '   ' }), /Enter a habit name/);
});

test('require a known category for good habits', () => {
  for (const category of [null, '', 'other']) {
    assert.throws(() => add({ ...draft, category }), /Choose a category/);
  }
});

test('save the identity line without changing other settings or habits', () => {
  const next = saveIdentity(seeded, '  I show up every day.  ', now);
  assert.deepEqual(next.settings, { ...seeded.settings, identityLine: 'I show up every day.' });
  assert.equal(next.habits, seeded.habits);
  assert.equal(next.identity.updatedAt, now.toISOString());
});

test('edit name, category and type while retaining the habit ID and its past marks', () => {
  const original = seeded.habits.find((habit) => habit.id === 'read');
  const renamed = saveHabit(seeded, { ...draft, category: 'health' }, now, 'unused', original.id);
  assert.deepEqual(renamed.habits.find((habit) => habit.id === original.id), {
    ...original, name: 'Write a sentence', category: 'health', updatedAt: now.toISOString(),
  });
  const weed = saveHabit(renamed, { ...draft, type: 'weed' }, now, 'unused', original.id);
  assert.equal(weed.habits.length, seeded.habits.length);
  assert.equal(weed.habits.find((habit) => habit.id === original.id).type, 'weed');
  assert.deepEqual(marksOn(weed, '2026-11-30'), ['health', 'learning']);
  assert.equal(changeLog(weed, original.id, 'done', now, 'stale'), weed);
});

test('archive an active habit and keep its existing marks while preventing new logs', () => {
  const next = archiveHabit(seeded, 'read', now);
  const archived = next.habits.find((habit) => habit.id === 'read');
  assert.equal(archived.archivedOn, today);
  assert.equal(isActiveHabit(archived, today), false);
  assert.deepEqual(marksOn(next, today), marksOn(seeded, today));
  const tomorrow = new Date('2026-12-02T17:00:00Z');
  assert.equal(changeLog(next, 'read', 'done', tomorrow, 'unused'), next);
  assert.deepEqual(marksOn(next, todayKey(tomorrow)), []);
  assert.throws(() => saveHabit(next, draft, tomorrow, 'unused', 'read'), /no longer active/);
});
