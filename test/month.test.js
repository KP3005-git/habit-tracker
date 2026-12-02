import assert from 'node:assert/strict';
import test from 'node:test';
import { changeLog, todayKey } from '../src/habits.js';
import { monthWeeks, shiftMonth } from '../src/month.js';
import { seedState } from '../src/seed.js';

const now = new Date('2026-12-02T02:00:00Z');
const today = todayKey(now);
const seeded = seedState(now);
const december = (state = seeded) => monthWeeks('2026-12', state, today).flat();

test('December 2026 starts on Tuesday and ends on Thursday in Sunday-first weeks', () => {
  const weeks = monthWeeks('2026-12', seeded, today);
  assert.deepEqual(weeks.map((week) => week.length), [7, 7, 7, 7, 7]);
  assert.deepEqual(december().map((day) => day?.number ?? null), [
    null, null, ...Array.from({ length: 31 }, (_, index) => index + 1), null, null,
  ]);
});

test('the today ring uses the Fort Wayne date and only appears in its month', () => {
  assert.deepEqual(december().filter((day) => day?.isToday).map((day) => day.date), ['2026-12-01']);
  assert.equal(monthWeeks('2026-11', seeded, today).flat().some((day) => day?.isToday), false);
});

test('marks use stored completions and weed notes, and reflect Today taps and undo', () => {
  const marksToday = (state) => december(state).find((day) => day?.isToday).marks;
  assert.deepEqual(marksToday(seeded), ['fitness', 'weed']);
  const completed = changeLog(seeded, 'water', 'done', now, 'new-health-log');
  assert.deepEqual(marksToday(completed), ['fitness', 'health', 'weed']);
  const undone = changeLog(completed, 'walk', 'done', now, 'undo-fitness-log');
  assert.deepEqual(marksToday(undone), ['health', 'weed']);
  assert.deepEqual(marksToday(changeLog(undone, 'scroll', 'undo', now)), ['health']);
});

test('empty days have no marks and never pick up logs from other dates or months', () => {
  assert.deepEqual(december().find((day) => day?.number === 2).marks, []);
  assert.deepEqual(december({ ...seeded, logs: [] }).find((day) => day?.isToday).marks, []);
});

test('previous and next months rebuild from their own logs, including across years', () => {
  const previous = shiftMonth('2026-12', -1);
  assert.equal(previous, '2026-11');
  const november = monthWeeks(previous, seeded, today).flat();
  assert.deepEqual(november.find((day) => day?.number === 29).marks,
    ['fitness', 'health', 'learning', 'mindfulness', 'weed']);
  assert.equal(shiftMonth(previous, 1), '2026-12');
  const next = shiftMonth('2026-12', 1);
  assert.equal(next, '2027-01');
  assert.equal(shiftMonth(next, -1), '2026-12');
  assert.ok(monthWeeks(next, seeded, today).flat().every((day) => !day?.marks.length));
  assert.equal(monthWeeks('2028-02', seeded, today).flat().filter(Boolean).length, 29);
});
