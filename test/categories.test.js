import assert from 'node:assert/strict';
import test from 'node:test';
import { archiveCategory, categoryDetails, categoryPalette, saveCategory, selectableCategories } from '../src/categories.js';
import { changeLog, todayKey } from '../src/habits.js';
import { monthLegend, monthWeeks } from '../src/month.js';
import { seedState } from '../src/seed.js';
import { saveHabit } from '../src/setup.js';

const now = new Date('2026-12-02T02:00:00Z');
const today = todayKey(now);
const olderState = seedState(now);
delete olderState.customCategories;
const draft = { name: '  Creative   work  ', color: categoryPalette[1].color };
const create = () => saveCategory(olderState, draft, 'creative', false, now);
const habitDraft = { name: 'Sketch', type: 'good', category: 'creative' };
const weeksFor = (state, month = '2026-12') => monthWeeks(month, state, today);

test('Fitness is unavailable in Setup and absent from the current seed and legend', () => {
  const state = seedState(now);
  assert.deepEqual(selectableCategories(state).map(({ id }) => id), ['health', 'learning', 'mindfulness']);
  assert.ok(state.habits.every(({ category }) => category !== 'fitness'));
  assert.throws(() => saveHabit(state, { ...habitDraft, category: 'fitness' }, now, 'sketch'), /Choose a category/);
  assert.deepEqual(monthLegend(state, weeksFor(state)).map(({ id }) => id), ['health', 'learning', 'mindfulness', 'weed']);
});

test('create a custom pebble on schema version 1 and use it for a habit, legend and mark', () => {
  const state = create();
  const category = { id: 'creative', name: 'Creative work', color: draft.color, archivedOn: null, updatedAt: now.toISOString() };
  assert.equal(state.schemaVersion, 1);
  assert.deepEqual(state.customCategories, [category]);
  assert.deepEqual(selectableCategories(state).at(-1), category);
  const logged = changeLog(saveHabit(state, habitDraft, now, 'sketch'), 'sketch', 'done', now, 'completion');
  const weeks = weeksFor(logged);
  assert.ok(weeks.flat().find((day) => day?.isToday).marks.includes('creative'));
  assert.deepEqual(monthLegend(logged, weeks).find(({ id }) => id === 'creative'), category);
});

test('rename a category while preserving the habit reference and existing marks', () => {
  const logged = changeLog(saveHabit(create(), habitDraft, now, 'sketch'), 'sketch', 'done', now, 'completion');
  const renamed = saveCategory(logged, { ...draft, name: 'Art' }, 'creative', true);
  assert.equal(selectableCategories(renamed).at(-1).name, 'Art');
  assert.equal(renamed.habits.at(-1).category, 'creative');
  assert.deepEqual(weeksFor(renamed), weeksFor(logged));
  assert.equal(monthLegend(renamed, weeksFor(renamed)).find(({ id }) => id === 'creative').name, 'Art');
});

test('archive a custom category and keep existing habits and marks displayable', () => {
  const logged = changeLog(saveHabit(create(), habitDraft, now, 'sketch'), 'sketch', 'done', now, 'completion');
  const archived = archiveCategory(logged, 'creative', now);
  const category = categoryDetails(archived, 'creative');
  assert.equal(category.archivedOn, today);
  assert.ok(!selectableCategories(archived).some(({ id }) => id === 'creative'));
  assert.throws(() => saveHabit(archived, habitDraft, now, 'another'), /Choose a category/);
  assert.equal(saveHabit(archived, habitDraft, now, 'unused', 'sketch').habits.at(-1).category, 'creative');
  assert.ok(monthLegend(archived, weeksFor(archived)).includes(category));
  assert.ok(!monthLegend(archived, weeksFor(archived, '2027-01')).includes(category));
  assert.throws(() => archiveCategory(archived, 'health', now), /no longer available/);
});

test('reject Fitness and Gym on create and rename regardless of case or surrounding spaces', () => {
  for (const name of ['  fItNeSs ', '\tGyM  ']) {
    assert.throws(() => saveCategory(olderState, { ...draft, name }, 'blocked'), /Fitness lives in King Maker/);
    assert.throws(() => saveCategory(create(), { ...draft, name }, 'creative', true), /Fitness lives in King Maker/);
  }
});

test('legacy Fitness and unknown marks stay visible only in the months where they were logged', () => {
  const legacy = { ...olderState.habits[0], id: 'legacy', category: 'fitness' };
  const state = { ...olderState, habits: [...olderState.habits, legacy] };
  const logged = changeLog(state, legacy.id, 'done', now, 'legacy-log');
  logged.logs.push({ ...logged.logs.at(-1), id: 'unknown-log', category: 'unknown' });
  const weeks = weeksFor(logged);
  assert.ok(weeks.flat().find((day) => day?.isToday).marks.includes('fitness'));
  const labels = monthLegend(logged, weeks).map(({ name }) => name);
  assert.ok(labels.includes('Fitness'));
  assert.ok(labels.includes('Other'));
  assert.ok(!monthLegend(logged, weeksFor(logged, '2027-01')).some(({ id }) => id === 'fitness'));
  assert.equal(saveHabit(logged, { ...habitDraft, category: 'fitness' }, now, 'unused', legacy.id).habits.at(-1).category, 'fitness');
});
