// Install this script in the Apps Script project opened from the private Sheet.
const HABIT_SYNC_COLUMNS = ['kind', 'id', 'updatedAt', 'deletedAt', 'data JSON'];
const HABIT_SYNC_FIELDS = {
  habit: ['name', 'type', 'category', 'schedule', 'createdOn', 'archivedOn'],
  category: ['name', 'color', 'archivedOn'],
  log: ['habitId', 'date', 'kind', 'loggedAt', 'category'],
  identity: ['line'],
};

// Run from the bound editor once. Web-app executions can lack an active Sheet.
// The binding is discovered from the container and kept in Script Properties.
function setupHabitSync() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet();
  if (!sheet) throw new Error('Open Apps Script from the private Sheet.');
  PropertiesService.getScriptProperties().setProperty('HABIT_SYNC_CONTAINER', sheet.getId());
}

function habitSyncKeyMatches(provided, expected) {
  if (typeof provided !== 'string' || provided.length > 1024 || !expected || expected.length > 1024)
    return false;
  let difference = provided.length ^ expected.length;
  for (let i = 0; i < expected.length; i++) {
    difference |= (provided.charCodeAt(i) || 0) ^ expected.charCodeAt(i);
  }
  return difference === 0;
}

function habitSyncTimestamp(value) {
  return typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
    habitSyncDate(value.slice(0, 10)) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().length === 24;
}

function habitSyncDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
}

function habitSyncFitness(value) {
  return typeof value === 'string' && ['fitness', 'gym'].includes(value.trim().toLowerCase());
}

function habitSyncText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function habitSyncValidData(kind, id, data) {
  if (kind === 'identity') return id === 'identity' && typeof data.line === 'string';
  if (kind === 'log') {
    return habitSyncText(data.habitId) && habitSyncDate(data.date) &&
      typeof data.loggedAt === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(data.loggedAt) &&
      habitSyncDate(data.loggedAt.slice(0, 10)) && Number.isFinite(Date.parse(data.loggedAt)) &&
      ((data.kind === 'noted' && data.category == null) ||
        (data.kind === 'done' && (data.category == null ||
          (habitSyncText(data.category) && !habitSyncFitness(data.category)))));
  }
  if (!habitSyncText(data.name) || habitSyncFitness(data.name) ||
    !(data.archivedOn === null || habitSyncDate(data.archivedOn))) return false;
  if (kind === 'category') {
    return !habitSyncFitness(id) && !['health', 'learning', 'mindfulness', 'weed', 'other'].includes(id) &&
      ['#367845', '#315FA8', '#936316', '#923D71'].includes(data.color);
  }
  return habitSyncDate(data.createdOn) && data.schedule === 'daily' &&
    ((data.type === 'good' && habitSyncText(data.category) && !habitSyncFitness(data.category)) ||
      (data.type === 'weed' && data.category === null));
}

function habitSyncOwn(object, field) {
  return Object.prototype.hasOwnProperty.call(object, field);
}

function habitSyncClean(record) {
  if (!record || typeof record.kind !== 'string' || !habitSyncOwn(HABIT_SYNC_FIELDS, record.kind) ||
    !habitSyncText(record.id) || record.id.length > 512 ||
    !habitSyncTimestamp(record.updatedAt) ||
    (habitSyncOwn(record, 'deletedAt') &&
      (!habitSyncTimestamp(record.deletedAt) || Date.parse(record.deletedAt) > Date.parse(record.updatedAt))) ||
    !record.data || typeof record.data !== 'object' || Array.isArray(record.data)) return null;
  const { kind, id, updatedAt, deletedAt } = record;
  const data = Object.fromEntries(HABIT_SYNC_FIELDS[kind].filter((field) => habitSyncOwn(record.data, field))
    .map((field) => [field, record.data[field]]));
  if (JSON.stringify(data).length > 45000 || !habitSyncValidData(kind, id, data)) return null;
  return {
    kind, id, updatedAt: new Date(updatedAt).toISOString(),
    ...(deletedAt ? { deletedAt: new Date(deletedAt).toISOString() } : {}), data,
  };
}

// Keep this version ordering aligned with src/sync-merge.js.
function habitSyncVersion({ kind, updatedAt, deletedAt, data }) {
  return JSON.stringify([updatedAt, deletedAt ? 0 : 1, deletedAt != null ? deletedAt : '',
    HABIT_SYNC_FIELDS[kind].map((field) => data[field]),
    HABIT_SYNC_FIELDS[kind].map((field) => habitSyncOwn(data, field))]);
}

function habitSyncRow({ kind, id, updatedAt, deletedAt, data }) {
  // Force text, including numeric-looking IDs, dates, and literal leading apostrophes.
  return [kind, id, updatedAt, deletedAt != null ? deletedAt : '', JSON.stringify(data)]
    .map((value) => value ? "'" + value : '');
}

function doPost(event) {
  const reply = (value) => ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
  const invalid = () => reply({ ok: false, error: 'Invalid request' });
  let lock;
  try {
    const body = event && event.postData ? event.postData.contents : undefined;
    if (typeof body !== 'string' || body.length > 1000000) return invalid();
    const request = JSON.parse(body);
    if (!request || typeof request !== 'object' || Array.isArray(request)) return invalid();
    const properties = PropertiesService.getScriptProperties();
    if (!habitSyncKeyMatches(request.key, properties.getProperty('HABIT_SYNC_KEY')))
      return reply({ ok: false, error: 'Check shared key' });
    if (!['push', 'pull', 'sync'].includes(request.action)) return invalid();
    const input = habitSyncOwn(request, 'records') ? request.records : [];
    if (!Array.isArray(input) || input.length > 2000 || (request.action === 'pull' && input.length))
      return invalid();
    const pushed = input.map(habitSyncClean);
    if (pushed.includes(null)) return invalid();

    lock = LockService.getScriptLock();
    lock.waitLock(10000);
    const container = properties.getProperty('HABIT_SYNC_CONTAINER');
    const workbook = container ? SpreadsheetApp.openById(container) : SpreadsheetApp.getActiveSpreadsheet();
    const existingTab = workbook.getSheetByName('Records');
    const tab = existingTab != null ? existingTab : workbook.insertSheet('Records');
    const width = HABIT_SYNC_COLUMNS.length;
    if (tab.getLastRow() === 0) tab.getRange(1, 1, 1, width).setValues([HABIT_SYNC_COLUMNS]);
    const lastRow = tab.getLastRow();
    if (JSON.stringify(tab.getRange(1, 1, 1, width).getDisplayValues()[0]) !==
      JSON.stringify(HABIT_SYNC_COLUMNS)) return invalid();
    const stored = new Map();
    const keyOf = ({ kind, id }) => JSON.stringify([kind, id]);
    const rows = lastRow > 1 ? tab.getRange(2, 1, lastRow - 1, width).getDisplayValues() : [];
    rows.forEach(([kind, id, updatedAt, deletedAt, json], index) => {
      if (![kind, id, updatedAt, deletedAt, json].some(Boolean)) return;
      const record = habitSyncClean({ kind, id, updatedAt, ...(deletedAt ? { deletedAt } : {}),
        data: JSON.parse(json) });
      if (!record || stored.has(keyOf(record))) throw new Error('Invalid records');
      stored.set(keyOf(record), { record, row: index + 2 });
    });

    const replacements = new Map();
    const additions = [];
    for (const record of pushed) {
      const key = keyOf(record);
      const existing = stored.get(key);
      if (existing && habitSyncVersion(record) <= habitSyncVersion(existing.record)) continue;
      const row = existing && existing.row != null ? existing.row : lastRow + additions.length + 1;
      stored.set(key, { record, row });
      if (row > lastRow) additions[row - lastRow - 1] = habitSyncRow(record);
      else replacements.set(row, habitSyncRow(record));
    }
    for (const [row, values] of replacements) tab.getRange(row, 1, 1, width).setValues([values]);
    if (additions.length) {
      const extraRows = lastRow + additions.length - tab.getMaxRows();
      if (extraRows > 0) tab.insertRowsAfter(tab.getMaxRows(), extraRows);
      tab.getRange(lastRow + 1, 1, additions.length, width).setValues(additions);
    }
    SpreadsheetApp.flush();
    return reply({ ok: true, serverTime: new Date().toISOString(),
      records: request.action === 'push' ? [] : [...stored.values()].map(({ record }) => record),
      accepted: pushed.length });
  } catch {
    return invalid();
  } finally {
    if (lock && lock.hasLock()) lock.releaseLock();
  }
}
