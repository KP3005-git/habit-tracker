import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { mergeRecords, syncRecords } from '../src/sync-merge.js';
import { changeLog } from '../src/habits.js';
import { saveHabit } from '../src/setup.js';
import { createEmptyState } from '../src/state.js';

const script = readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8');
const key = 'example-shared-key';
const time = new Date('2026-12-01T17:00:00.000Z');
const later = new Date(+time + 2000);
const habit = {
  kind: 'habit', id: 'read', updatedAt: time.toISOString(),
  data: { name: 'Read', type: 'good', category: 'learning', schedule: 'daily',
    createdOn: '2026-12-01', archivedOn: null },
};

function server({ secret = key } = {}) {
  const properties = new Map(secret === null ? [] : [['HABIT_SYNC_KEY', secret]]);
  const rows = [];
  const writes = [];
  let held = false;
  let bound = true;
  let created = false;
  let acquisitions = 0;
  let capacity = 1000;
  const tab = {
    getLastRow: () => rows.length,
    getMaxRows: () => capacity,
    insertRowsAfter: (after, count) => {
      assert.equal(after, capacity);
      capacity += count;
    },
    getRange(row, col, height, width) {
      assert.ok(held);
      assert.equal(col, 1);
      assert.equal(width, 5);
      assert.ok(row + height - 1 <= capacity);
      return {
        setValues(values) {
          assert.equal(values.length, height);
          values.forEach((cells, index) => {
            writes.push([...cells]);
            rows[row + index - 1] = Array.from(cells, (cell) => {
              assert.ok(!/^\s*[=+@-]/.test(cell), 'unsafe formula cell');
              return cell.startsWith("'") ? cell.slice(1) : cell;
            });
          });
        },
        getDisplayValues: () => rows.slice(row - 1, row - 1 + height),
      };
    },
  };
  const workbook = {
    getId: () => 'EXAMPLE-CONTAINER',
    getSheetByName(name) {
      assert.equal(name, 'Records');
      return created ? tab : null;
    },
    insertSheet(name) {
      assert.equal(name, 'Records');
      assert.ok(!created);
      created = true;
      return tab;
    },
  };
  const context = vm.createContext({
    SpreadsheetApp: {
      getActiveSpreadsheet: () => bound ? workbook : null,
      openById(id) {
        assert.equal(id, workbook.getId());
        return workbook;
      },
      flush: () => assert.ok(held),
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (name) => properties.get(name) ?? null,
        setProperty: (name, value) => properties.set(name, value),
      }),
    },
    LockService: {
      getScriptLock: () => ({
        waitLock: () => {
          assert.equal(held, false);
          held = true;
          acquisitions++;
        },
        hasLock: () => held,
        releaseLock: () => { held = false; },
      }),
    },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (text) => ({
        setMimeType(mimeType) {
          assert.equal(mimeType, 'json');
          return text;
        },
      }),
    },
  });
  vm.runInContext(script, context);
  const raw = (contents) => {
    const result = JSON.parse(context.doPost({ postData: { contents } }));
    assert.equal(held, false);
    assert.ok(!JSON.stringify(result).includes(key));
    return result;
  };
  return {
    raw, rows, writes, acquisitions: () => acquisitions,
    post: (body) => raw(JSON.stringify({ key, ...body })),
    emulateWebApp() {
      context.setupHabitSync();
      bound = false;
    },
  };
}

test('the Sheet requires the right key and rejects an unset key before taking a lock', () => {
  const configured = server();
  for (const badKey of ['', key + 'x', key.slice(0, -1), 'x' + key.slice(1), null]) {
    assert.deepEqual(configured.post({ key: badKey, action: 'pull' }), { ok: false, error: 'Check shared key' });
  }
  const unset = server({ secret: null });
  assert.deepEqual(unset.post({ action: 'pull' }), { ok: false, error: 'Check shared key' });
  assert.equal(configured.acquisitions(), 0);
  assert.equal(unset.acquisitions(), 0);
});

test('push, sync and pull use highest update time and the same tie rule as the client', () => {
  const sheet = server();
  sheet.emulateWebApp();
  assert.deepEqual(sheet.post({ action: 'pull' }).records, []);
  assert.deepEqual(sheet.rows[0], ['kind', 'id', 'updatedAt', 'deletedAt', 'data JSON']);
  const first = sheet.post({ action: 'push', records: [habit] });
  assert.equal(first.accepted, 1);
  assert.deepEqual(first.records, []);
  const updated = { ...habit, updatedAt: later.toISOString(), data: { ...habit.data, name: 'Read more' } };
  const changed = sheet.post({ action: 'sync', records: [updated, habit] });
  assert.equal(changed.accepted, 2);
  assert.equal(new Date(changed.serverTime).toISOString(), changed.serverTime);
  assert.deepEqual(changed.records, [updated]);
  const tombstone = { ...updated, deletedAt: updated.updatedAt };
  const best = { ...updated, data: { archivedOn: null, ...updated.data, name: 'Read one page' } };
  const tied = sheet.post({ action: 'sync', records: [tombstone, best] });
  assert.deepEqual(tied.records, syncRecords(mergeRecords(createEmptyState(), [updated, tombstone, best])));
  assert.deepEqual(sheet.post({ action: 'pull' }).records, [best]);
  assert.equal(sheet.rows.length, 2);
});

test('invalid input is rejected before taking a lock or writing rows', () => {
  const sheet = server();
  const invalid = { ok: false, error: 'Invalid request' };
  for (const contents of ['abc', 'null', '[]', ' '.repeat(1_000_001)]) assert.deepEqual(sheet.raw(contents), invalid);
  for (const request of [
    { action: 'unknown' }, { action: 'sync', records: {} }, { action: 'pull', records: [habit] },
    { action: 'push', records: [habit, { ...habit, kind: 'unknown' }] },
    { action: 'push', records: [{ ...habit, id: '' }] },
    { action: 'push', records: [{ ...habit, updatedAt: '2026-02-31T17:00:00.000Z' }] },
    { action: 'push', records: [{ ...habit, data: { ...habit.data, category: 'gYm' } }] },
    { action: 'push', records: [{ ...habit, deletedAt: later.toISOString() }] },
    { action: 'push', records: [{ ...habit, data: { ...habit.data, name: 'a'.repeat(45_001) } }] },
  ]) assert.deepEqual(sheet.post(request), invalid);
  assert.equal(sheet.acquisitions(), 0);
  assert.deepEqual(sheet.rows, []);
});

test('formula-like IDs, literal apostrophes, numeric-looking IDs and habit names round-trip as text', () => {
  const sheet = server();
  const records = ['=SUM(1,2)', ' +10', '-10', '@user', "'=literal", '0001'].map((id) => ({
    ...habit, id, data: { ...habit.data, name: '=Habit name' },
  }));
  assert.equal(sheet.post({ action: 'push', records }).accepted, records.length);
  assert.deepEqual(sheet.writes.slice(1).map((row) => row[1]), records.map(({ id }) => "'" + id));
  assert.deepEqual(sheet.post({ action: 'pull' }).records, records);
});

test('devices exchange independent entries and permanently reconcile duplicate completions through the Sheet', () => {
  const sheet = server();
  const initial = saveHabit(createEmptyState(), habit.data, time, 'read');
  let a = changeLog(initial, 'read', 'done', time, 'early');
  let b = changeLog(initial, 'read', 'done', later, 'late');
  const sync = (state) => mergeRecords(state, sheet.post({ action: 'sync', records: syncRecords(state) }).records);
  a = sync(a);
  b = sync(b);
  b = sync(b);
  a = sync(a);
  for (const state of [a, b]) {
    assert.deepEqual(state.logs.filter((log) => !log.deletedAt).map(({ id }) => id), ['early']);
    assert.ok(state.logs.find(({ id }) => id === 'late').deletedAt);
  }
  assert.equal(sync(a), a);
  assert.equal(sync(b), b);
});

function codeWithoutCommentsOrStrings(source) {
  let output = '';
  for (let i = 0; i < source.length; ) {
    const next = source.slice(i, i + 2);
    if (next === '//') {
      const end = source.indexOf('\n', i);
      output += end === -1 ? '' : '\n';
      i = end === -1 ? source.length : end;
      continue;
    }
    if (next === '/*') {
      const end = source.indexOf('*/', i + 2);
      if (end === -1) break;
      output += source.slice(i, end + 2).replace(/[^\n]/g, ' ');
      i = end + 2;
      continue;
    }
    const quote = source[i];
    if (quote === "'" || quote === '"' || quote === '`') {
      output += ' ';
      i += 1;
      while (i < source.length && source[i] !== quote) {
        if (source[i] === '\\') i += 1;
        i += 1;
      }
      i += 1;
      continue;
    }
    output += source[i];
    i += 1;
  }
  return output;
}

test('Code.gs uses only Apps Script-safe syntax (no numeric separators, ??, or ?.)', async () => {
  const code = codeWithoutCommentsOrStrings(script);
  assert.equal(code.match(/\d_\d/g), null);
  assert.equal(code.match(/\?\?/g), null);
  assert.equal(code.match(/\?\./g), null);
  assert.equal(code.match(/\?\?=|\|\|=|&&=/g), null);

  const acorn = await import('../scripts/vendor/acorn.mjs');
  acorn.parse(script, { ecmaVersion: 2019, sourceType: 'script' });
});
