import assert from 'node:assert/strict';
import test from 'node:test';
import { changeLog, habitProgress, overallProgress, shiftDate, todayKey } from '../src/habits.js';
import { seedState } from '../src/seed.js';

const now = new Date('2026-12-01T17:00:00Z');
const today = '2026-12-01';
const habit = { id: 'read', createdOn: '2026-01-01', archivedOn: null, type: 'good' };

function completions(length, end = today) {
  return Array.from({ length }, (_, index) => ({
    habitId: habit.id, kind: 'done', date: shiftDate(end, index + 1 - length),
  }));
}

test('growth stages follow the current streak at every threshold', () => {
  for (const [days, stage] of [
    [1, 'Seed'], [2, 'Sprout'], [6, 'Sprout'], [7, 'Sapling'], [13, 'Sapling'],
    [14, 'Young tree'], [20, 'Young tree'], [21, 'Strong tree'], [22, 'Strong tree'],
  ]) {
    assert.deepEqual(habitProgress(habit, completions(days), today), {
      current: days, best: days, done: true, stage, wilting: false,
    });
  }
  assert.equal(habitProgress({ ...habit, createdOn: today }, [], today).stage, 'Seed');
});

test('current streak holds through the next local day, and best survives missed days', () => {
  const logs = [...completions(8, '2026-11-10'), ...completions(3, '2026-11-30')].reverse();
  assert.deepEqual(habitProgress(habit, logs, today), {
    current: 3, best: 8, done: false, stage: 'Sprout', wilting: false,
  });
  assert.deepEqual(habitProgress(habit, logs, '2026-12-02'), {
    current: 0, best: 8, done: false, stage: 'Wilting sprout', wilting: true,
  });
});

test('logging a wilting habit regrows it from seed and undo restores wilting', () => {
  const seeded = seedState(now);
  const breath = seeded.habits.find(({ id }) => id === 'breath');
  assert.equal(habitProgress(breath, seeded.logs, today).stage, 'Wilting sprout');
  const logged = changeLog(seeded, breath.id, 'done', now, 'done');
  assert.deepEqual(habitProgress(breath, logged.logs, today), {
    current: 1, best: 2, done: true, stage: 'Seed', wilting: false,
  });
  assert.equal(overallProgress(logged.logs, today).xp, 480);
  const undone = changeLog(logged, breath.id, 'done', now, 'unused');
  assert.deepEqual(undone.logs.filter((log) => !log.deletedAt), seeded.logs);
  assert.equal(undone.logs.at(-1).id, 'done');
  assert.ok(undone.logs.at(-1).deletedAt > logged.logs.at(-1).updatedAt);
});

test('XP advances 15 per done, levels advance every 300, and shared days count once', () => {
  const logs = completions(19);
  assert.deepEqual(overallProgress(logs, today), { xp: 285, level: 1, fraction: 0.95, streak: 19 });
  logs.push({ habitId: 'read', kind: 'done', date: today }, { kind: 'noted', date: today });
  assert.deepEqual(overallProgress(logs, today), { xp: 300, level: 2, fraction: 0, streak: 19 });
  assert.deepEqual(overallProgress([], today), { xp: 0, level: 1, fraction: 0, streak: 0 });
});

test('weed undo removes only the last note on the current local date', () => {
  const seeded = seedState(now);
  const once = changeLog(seeded, 'scroll', 'note', now, 'note-a');
  const twice = changeLog(once, 'scroll', 'note', now, 'note-b');
  const undone = changeLog(twice, 'scroll', 'undo', now, 'unused');
  assert.deepEqual(undone.logs.filter((log) => !log.deletedAt), once.logs);
  assert.equal(undone.logs.at(-1).id, 'note-b');
  const tomorrow = new Date('2026-12-02T05:00:00Z');
  assert.equal(changeLog(twice, 'scroll', 'undo', tomorrow, 'unused'), twice);
  assert.deepEqual(overallProgress(twice.logs, today), overallProgress(seeded.logs, today));
});

test('Indianapolis midnight keys each completion to its own day in winter and summer', () => {
  for (const [before, after, first, second] of [
    ['2026-12-02T04:59:59.999Z', '2026-12-02T05:00:00Z', '2026-12-01', '2026-12-02'],
    ['2026-07-01T03:59:59.999Z', '2026-07-01T04:00:00Z', '2026-06-30', '2026-07-01'],
    ['2026-03-09T03:59:59.999Z', '2026-03-09T04:00:00Z', '2026-03-08', '2026-03-09'],
  ]) {
    const firstTap = new Date(before);
    const nextTap = new Date(after);
    assert.equal(todayKey(firstTap), first);
    assert.equal(todayKey(nextTap), second);
    const logged = changeLog({ habits: [habit], logs: [] }, 'read', 'done', firstTap, 'first');
    const loggedAgain = changeLog(logged, 'read', 'done', nextTap, 'second');
    assert.deepEqual(loggedAgain.logs.map(({ date, loggedAt }) => [date, loggedAt]),
      [[first, firstTap.toISOString()], [second, nextTap.toISOString()]]);
    assert.equal(habitProgress(habit, loggedAgain.logs, second).current, 2);
    const undone = changeLog(loggedAgain, 'read', 'done', nextTap, 'unused');
    assert.deepEqual(undone.logs.filter((log) => !log.deletedAt), logged.logs);
  }
});

test('fictional seed produces the same stages on any first-run date', () => {
  for (const time of [now, new Date()]) {
    const { habits, logs } = seedState(time);
    assert.deepEqual(habits.filter(({ type }) => type === 'good').map((item) => {
      const { current, stage, done } = habitProgress(item, logs, todayKey(time));
      return [current, stage, done];
    }), [[8, 'Sapling', false], [21, 'Strong tree', false], [0, 'Wilting sprout', false]]);
    assert.ok(logs.every(({ loggedAt, date }) => todayKey(new Date(loggedAt)) === date));
  }
});
