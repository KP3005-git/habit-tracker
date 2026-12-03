import assert from 'node:assert/strict';
import test from 'node:test';
import { parseBackup, serializeBackup } from '../src/backup.js';
import { seedState } from '../src/seed.js';
import { createEmptyState, defaultIdentity } from '../src/state.js';
import { openStore } from '../src/storage.js';

const now = new Date('2026-12-01T17:00:00Z');

test('export includes the version 1 document and round-trips habits, categories, and logs', () => {
  const state = seedState(now);
  state.customCategories.push({ id: 'art', name: 'Art', color: '#315FA8', archivedOn: '2026-12-01' });
  state.habits[0].category = 'art';
  state.logs[0].category = 'fitness';
  state.logs[1].category = 'retired-category';
  const exported = serializeBackup(state);
  assert.deepEqual(Object.keys(JSON.parse(exported)).sort(),
    ['customCategories', 'habits', 'logs', 'schemaVersion', 'settings']);
  assert.deepEqual(parseBackup(exported), state);
});

test('older version 1 documents can omit custom categories and first-run state', () => {
  const { customCategories, ...legacy } = seedState(now);
  delete legacy.settings.firstRunPending;
  assert.deepEqual(parseBackup(JSON.stringify(legacy)), { ...legacy, customCategories: [] });
  assert.deepEqual(JSON.parse(serializeBackup(legacy)), { ...legacy, customCategories: [] });
});

test('import rejects malformed JSON, missing schema, and unsupported schema', () => {
  for (const bad of ['{', 'null', '[]', '{}', '{"schemaVersion":2}']) {
    assert.throws(() => parseBackup(bad));
  }
});

test('import rejects invalid settings, categories, habits, and logs', () => {
  for (const corrupt of [
    (state) => { state.settings = null; },
    (state) => { state.settings.theme = 'system'; },
    (state) => { state.customCategories = null; },
    (state) => { state.customCategories = [{ id: 'x', name: ' Gym ', color: '#315FA8', archivedOn: null }]; },
    (state) => { state.habits[0].createdOn = '2026-02-31'; },
    (state) => { state.habits[0].category = 123; },
    (state) => { state.logs[0].habitId = 'missing'; },
    (state) => { state.logs.push({ ...state.logs[0], id: 'duplicate-completion' }); },
  ]) {
    const state = seedState(now);
    corrupt(state);
    assert.throws(() => parseBackup(JSON.stringify(state)));
  }
});

test('a fresh store starts empty and reopening preserves saved first-run choices', async (t) => {
  const entries = new Map();
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (key) => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) },
  });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  });

  const store = await openStore();
  assert.deepEqual(store.state, createEmptyState());
  assert.deepEqual(store.state.habits, []);
  assert.deepEqual(store.state.logs, []);
  assert.equal(store.state.settings.identityLine, defaultIdentity);
  assert.equal(store.state.settings.firstRunPending, true);

  const finished = await store.update((current) => ({
    ...current, settings: { ...current.settings, identityLine: 'I make time to read.', firstRunPending: false },
  }));
  assert.deepEqual((await openStore()).state, finished);
});
