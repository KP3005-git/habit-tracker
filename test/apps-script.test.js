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
    callDoPost: (event) => {
      const result = JSON.parse(context.doPost(event));
      assert.equal(held, false);
      return result;
    },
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

const REGEX_PRECEDING_KEYWORDS = new Set([
  'return', 'throw', 'case', 'default', 'delete', 'void', 'typeof',
  'await', 'yield', 'in', 'instanceof', 'new', 'else', 'do', 'of',
]);
const ES2020_MEMBER_APIS = new Set([
  'replaceAll', 'matchAll', 'findLast', 'findLastIndex', 'toSorted', 'toReversed', 'toSpliced',
]);
const ES2020_STATIC_APIS = new Map([
  ['Object', new Set(['hasOwn', 'groupBy'])],
  ['Promise', new Set(['allSettled', 'any'])],
  ['Map', new Set(['groupBy'])],
  ['import', new Set(['meta'])],
]);

function canStartRegex(prev) {
  if (!prev) return true;
  if (prev.type === 'ident') return REGEX_PRECEDING_KEYWORDS.has(prev.value);
  return prev.type === 'punct' && !['', ')', ']', '++', '--'].includes(prev.value);
}

function findEs2020PlusSyntax(source) {
  const findings = [];
  const templateBraces = [];
  let line = 1;
  let index = 0;
  let prev = null;
  let prevPrev = null;

  const pushToken = (type, value) => {
    prevPrev = prev;
    prev = { type, value };
  };

  const scanTemplateChunk = () => {
    while (index < source.length) {
      const ch = source[index];
      if (ch === '\\') {
        if (source[index + 1] === '\n') line++;
        index += 2;
      } else if (ch === '`') {
        index++;
        pushToken('template', '`');
        return;
      } else if (ch === '$' && source[index + 1] === '{') {
        index += 2;
        templateBraces.push(0);
        pushToken('punct', '${');
        return;
      } else {
        if (ch === '\n') line++;
        index++;
      }
    }
  };

  while (index < source.length) {
    const ch = source[index];
    const next = source[index + 1];

    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      if (ch === '\n') line++;
      index++;
      continue;
    }

    if (ch === '/' && next === '/') {
      while (index < source.length && source[index] !== '\n') index++;
      continue;
    }

    if (ch === '/' && next === '*') {
      index += 2;
      while (index < source.length && !(source[index] === '*' && source[index + 1] === '/')) {
        if (source[index] === '\n') line++;
        index++;
      }
      index += 2;
      continue;
    }

    if (ch === '\'' || ch === '"') {
      const quote = ch;
      index++;
      while (index < source.length && source[index] !== quote) {
        if (source[index] === '\\') {
          if (source[index + 1] === '\n') line++;
          index += 2;
        } else {
          if (source[index] === '\n') line++;
          index++;
        }
      }
      index++;
      pushToken('string', quote);
      continue;
    }

    if (ch === '`') {
      index++;
      scanTemplateChunk();
      continue;
    }

    if (ch === '/' && canStartRegex(prev)) {
      const startLine = line;
      let inClass = false;
      index++;
      while (index < source.length) {
        const cur = source[index];
        if (cur === '\\') {
          index += 2;
        } else if (cur === '[' && !inClass) {
          inClass = true;
          index++;
        } else if (cur === ']' && inClass) {
          inClass = false;
          index++;
        } else if (cur === '/' && !inClass) {
          index++;
          break;
        } else {
          if (cur === '\n') line++;
          index++;
        }
      }
      let flags = '';
      while (index < source.length && /[a-zA-Z]/.test(source[index])) flags += source[index++];
      if (/[dv]/.test(flags)) findings.push({ line: startLine, syntax: `regex /${flags} flag` });
      pushToken('regex', '/');
      continue;
    }

    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(next || ''))) {
      const startLine = line;
      const start = index;
      if (ch === '0' && /[bBoOxX]/.test(next || '')) {
        index += 2;
        while (index < source.length && /[0-9a-fA-F_]/.test(source[index])) index++;
      } else {
        while (index < source.length && /[0-9_]/.test(source[index])) index++;
        if (source[index] === '.') {
          index++;
          while (index < source.length && /[0-9_]/.test(source[index])) index++;
        }
        if ((source[index] === 'e' || source[index] === 'E') && /[0-9+-]/.test(source[index + 1] || '')) {
          index++;
          if (source[index] === '+' || source[index] === '-') index++;
          while (index < source.length && /[0-9_]/.test(source[index])) index++;
        }
      }
      const literal = source.slice(start, index);
      if (literal.includes('_')) findings.push({ line: startLine, syntax: `numeric separator (${literal})` });
      if (source[index] === 'n') {
        index++;
        findings.push({ line: startLine, syntax: `BigInt literal (${literal}n)` });
      }
      pushToken('number', literal);
      continue;
    }

    if (/[a-zA-Z_$]/.test(ch)) {
      const start = index;
      while (index < source.length && /[a-zA-Z0-9_$]/.test(source[index])) index++;
      const ident = source.slice(start, index);
      if (ident === 'globalThis') findings.push({ line, syntax: 'globalThis' });
      if (prev && prev.type === 'punct' && prev.value === '.') {
        const staticSet = prevPrev && prevPrev.type === 'ident' ? ES2020_STATIC_APIS.get(prevPrev.value) : null;
        if (staticSet && staticSet.has(ident)) {
          findings.push({ line, syntax: `${prevPrev.value}.${ident}` });
        } else if (ES2020_MEMBER_APIS.has(ident) || (ident === 'at' && source[index] === '(')) {
          findings.push({ line, syntax: `.${ident}` });
        }
      }
      pushToken('ident', ident);
      continue;
    }

    if (ch === '?' && next === '?' && source[index + 2] === '=') {
      findings.push({ line, syntax: '??=' });
      index += 3;
      pushToken('punct', '??=');
      continue;
    }
    if (ch === '?' && next === '?') {
      findings.push({ line, syntax: '??' });
      index += 2;
      pushToken('punct', '??');
      continue;
    }
    if ((ch === '&' && next === '&' && source[index + 2] === '=') ||
      (ch === '|' && next === '|' && source[index + 2] === '=')) {
      const op = source.slice(index, index + 3);
      findings.push({ line, syntax: op });
      index += 3;
      pushToken('punct', op);
      continue;
    }
    if (ch === '?' && next === '.' && !/[0-9]/.test(source[index + 2] || '')) {
      findings.push({ line, syntax: '?.' });
      index += 2;
      pushToken('punct', '?.');
      continue;
    }
    if (ch === '#') {
      findings.push({ line, syntax: 'private identifier (#)' });
      index++;
      pushToken('punct', '#');
      continue;
    }

    if (ch === '{' && templateBraces.length) templateBraces[templateBraces.length - 1]++;
    if (ch === '}' && templateBraces.length) {
      if (templateBraces[templateBraces.length - 1] === 0) {
        templateBraces.pop();
        index++;
        scanTemplateChunk();
        continue;
      }
      templateBraces[templateBraces.length - 1]--;
    }

    if (ch === '(' && prev && prev.type === 'ident' && prev.value === 'import') {
      findings.push({ line, syntax: 'dynamic import()' });
    }
    if ((ch === '+' && next === '+') || (ch === '-' && next === '-')) {
      const op = ch + next;
      index += 2;
      pushToken('punct', op);
      continue;
    }

    index++;
    pushToken('punct', ch);
  }

  return findings;
}

test('apps-script/Code.gs parses cleanly and avoids ES2020+ syntax rejected by Apps Script', () => {
  new vm.Script(script, { filename: 'apps-script/Code.gs' });
  assert.deepEqual(findEs2020PlusSyntax(script), []);
  assert.deepEqual(
    findEs2020PlusSyntax('const limit = 45_000 + 1_000_000; const v = a?.b ?? c; a ??= 1; const big = 10n;'),
    [
      { line: 1, syntax: 'numeric separator (45_000)' },
      { line: 1, syntax: 'numeric separator (1_000_000)' },
      { line: 1, syntax: '?.' },
      { line: 1, syntax: '??' },
      { line: 1, syntax: '??=' },
      { line: 1, syntax: 'BigInt literal (10n)' },
    ],
  );
  assert.deepEqual(
    findEs2020PlusSyntax("const s = '45_000 ?? ?.'; const r = /\\?\\.\\d_0/; const n = ok ? .5 : 1; // 1_000"),
    [],
  );
});

test('doPost rejects missing or partial event objects without throwing or taking a lock', () => {
  const sheet = server();
  const invalid = { ok: false, error: 'Invalid request' };
  for (const event of [undefined, null, {}, { postData: null }, { postData: {} }]) {
    assert.deepEqual(sheet.callDoPost(event), invalid);
  }
  assert.equal(sheet.acquisitions(), 0);
});
