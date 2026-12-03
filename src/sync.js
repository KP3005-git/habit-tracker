import { isTimestamp } from './record-time.js';
import { mergeRecords, recordKey, syncRecords } from './sync-merge.js';

export const syncSettingsKey = 'habit-tracker-sync';
const urlPattern = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
const maxRequestLength = 1_000_000;

export function validateSettings(url, key) {
  const errors = {};
  if (!urlPattern.test(url.trim())) errors.url = 'Enter a Google Apps Script URL ending in /exec.';
  if (!key.trim() || key.trim().length > 1024) errors.key = 'Enter a shared key of 1 to 1024 characters.';
  return errors;
}

const version = ({ updatedAt, deletedAt }) => deletedAt ? updatedAt + ':' + deletedAt : updatedAt;
const sameConnection = (a, b) => a?.url === b?.url && a?.key === b?.key;

// Coordinate tabs where Web Locks is available.
const exclusiveSync = (run) => globalThis.navigator?.locks
  ? navigator.locks.request(syncSettingsKey, run)
  : run();

function deviceStorage() {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

function readSettings(storage) {
  try {
    const saved = JSON.parse(storage.getItem(syncSettingsKey));
    if (saved && !Object.keys(validateSettings(saved.url, saved.key)).length) {
      return { url: saved.url, key: saved.key, pushWatermark: saved.pushWatermark,
        lastSyncAt: isTimestamp(saved.lastSyncAt) ? saved.lastSyncAt : null };
    }
  } catch {
    // An unreadable preference leaves sync disconnected.
  }
  return undefined;
}

export function createSync({
  read, merge, storage = deviceStorage(), fetcher = globalThis.fetch,
  online = () => navigator.onLine, now = () => new Date(),
  setTimer = setTimeout, clearTimer = clearTimeout, exclusive = exclusiveSync,
}) {
  let settings = readSettings(storage);

  let generation = 0;
  let failures = 0;
  let timer;
  let running;
  let rerun = false;
  let notify = () => {};
  const connectionStatus = () => settings?.lastSyncAt ? 'synced' : settings ? 'ready' : 'disconnected';
  let status = connectionStatus();

  const persist = (next) => {
    if (next) storage.setItem(syncSettingsKey, JSON.stringify(next));
    else storage.removeItem(syncSettingsKey);
    settings = next;
  };

  function report(next) {
    status = next;
    notify(status, settings?.lastSyncAt);
  }

  function refreshConnection() {
    const latest = readSettings(storage);
    const changed = !sameConnection(settings, latest);
    const newSyncTime = latest?.lastSyncAt !== settings?.lastSyncAt;
    settings = latest;
    if (changed) {
      generation++;
      failures = 0;
      clearTimer(timer);
    }
    if (changed || newSyncTime) report(connectionStatus());
    return changed;
  }

  function schedule(delay) {
    clearTimer(timer);
    if (settings) timer = setTimer(syncNow, delay);
  }

  async function request(connection, action, records) {
    const response = await fetcher(connection.url, {
      method: 'POST',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({ key: connection.key, action, records }),
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) return null;
    const result = await response.json().catch(() => null);
    return result?.ok === true && result.accepted === records.length && Array.isArray(result.records)
      ? result : null;
  }

  async function run(connection, activeGeneration) {
    const active = () => activeGeneration === generation && sameConnection(connection, readSettings(storage));
    let failure = 'offline';
    try {
      if (!online()) throw new Error();
      const records = syncRecords(await read());
      if (!active()) return;
      const watermark = { ...connection.pushWatermark };
      const pending = records.filter((record) => watermark[recordKey(record)] !== version(record));
      let offset = 0;
      let result;
      do {
        const batch = [];
        let size = JSON.stringify({ key: connection.key, action: 'sync', records: [] }).length;
        while (offset < pending.length) {
          const record = pending[offset];
          const length = JSON.stringify(record).length + 1;
          if (size + length > maxRequestLength || batch.length === 2000) break;
          batch.push(record);
          size += length;
          offset++;
        }
        if (!batch.length && offset < pending.length) {
          failure = 'check';
          throw new Error();
        }
        const action = offset < pending.length ? 'push' : batch.length ? 'sync' : 'pull';
        result = await request(connection, action, batch);
        if (!active()) return;
        if (!result) {
          failure = 'check';
          throw new Error();
        }
        for (const record of batch) watermark[recordKey(record)] = version(record);
      } while (offset < pending.length);

      const merged = await merge((current) => active() ? mergeRecords(current, result.records) : current);
      if (!active()) return;
      // Acknowledge only the captured snapshot. Edits made during the request stay pending.
      persist({ ...connection, pushWatermark: watermark, lastSyncAt: now().toISOString() });
      failures = 0;
      report('synced');
      if (syncRecords(merged).some((record) => watermark[recordKey(record)] !== version(record))) schedule(2500);
    } catch {
      if (!active()) return;
      report(failure);
      schedule(Math.min(300_000, 2000 * 2 ** Math.min(failures++, 8)));
    }
  }

  function syncNow() {
    if (!settings) return Promise.resolve();
    clearTimer(timer);
    if (running) {
      rerun = true;
      return running;
    }
    const acquire = async () => exclusive(() => {
      refreshConnection();
      return settings && run(settings, generation);
    });
    running = acquire().catch(() => {
      if (settings) {
        report('offline');
        schedule(2000);
      }
    }).finally(() => {
      running = undefined;
      if (rerun) {
        rerun = false;
        schedule(0);
      }
    });
    return running;
  }

  return {
    settings: () => ({ url: settings?.url ?? '', key: settings?.key ?? '' }),
    onStatus(callback) {
      notify = callback;
      report(status);
    },
    configure(url, key) {
      const errors = validateSettings(url, key);
      if (Object.keys(errors).length) return errors;
      url = url.trim();
      key = key.trim();
      try {
        if (settings?.url !== url || settings?.key !== key) {
          persist({ url, key, lastSyncAt: null, pushWatermark: {} });
          generation++;
          failures = 0;
          report('ready');
        }
        syncNow();
        return {};
      } catch {
        return { key: 'Could not save sync settings on this device.' };
      }
    },
    disconnect() {
      try {
        persist(null);
      } catch {
        return false;
      }
      generation++;
      rerun = false;
      clearTimer(timer);
      report('disconnected');
      return true;
    },
    changed() {
      if (!failures) schedule(2500);
    },
    storageChanged() {
      if (refreshConnection() && settings) syncNow();
    },
    syncNow,
  };
}
