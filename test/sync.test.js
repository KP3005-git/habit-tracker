import assert from 'node:assert/strict';
import test from 'node:test';
import { serializeBackup } from '../src/backup.js';
import { changeLog } from '../src/habits.js';
import { saveHabit } from '../src/setup.js';
import { createEmptyState } from '../src/state.js';
import { createSync, syncSettingsKey } from '../src/sync.js';

const url = 'https://script.google.com/macros/s/AKfycb-EXAMPLE/exec';
const key = 'example-shared-key';
const now = new Date('2026-12-01T17:00:00.000Z');

function fixture() {
  let state = saveHabit(createEmptyState(), { name: 'Read', type: 'good', category: 'learning' }, now, 'read');
  const requests = [];
  const entries = new Map();
  const storage = {
    getItem: (name) => entries.get(name) ?? null,
    setItem: (name, value) => entries.set(name, value),
    removeItem: (name) => entries.delete(name),
  };
  const timers = new Map();
  const fireTimer = async () => {
    const [id, { callback }] = [...timers][0];
    timers.delete(id);
    await callback();
  };
  const acknowledged = (records) => ({
    ok: true, json: async () => ({ ok: true, serverTime: now.toISOString(), accepted: records.length, records }),
  });
  let reply = acknowledged;
  let online = true;
  const statuses = [];
  function makeClient(exclusive) {
    const client = createSync({
      read: async () => state,
      merge: async (change) => (state = change(state)),
      storage, exclusive,
      fetcher: async (url, options) => {
        const body = JSON.parse(options.body);
        requests.push({ url, options, ...body });
        return reply(body.records);
      },
      online: () => online,
      now: () => now,
      setTimer(callback, delay) {
        const id = Symbol();
        timers.set(id, { callback, delay });
        return id;
      },
      clearTimer: (id) => timers.delete(id),
    });
    client.onStatus((status) => statuses.push(status));
    return client;
  }
  const client = makeClient();
  return { acknowledged, client, makeClient, requests, statuses, fireTimer,
    delay: () => [...timers.values()][0]?.delay,
    saved: () => JSON.parse(storage.getItem(syncSettingsKey)),
    setOnline: (value) => { online = value; },
    setReply: (handler) => { reply = handler; },
    state: () => state,
    complete: () => { state = changeLog(state, 'read', 'done', now, 'completion'); },
  };
}

test('unconfigured settings never fetch and invalid settings are rejected separately', async () => {
  const f = fixture();
  assert.deepEqual(Object.keys(f.client.configure('https://example.invalid/exec', '  ')), ['url', 'key']);
  assert.deepEqual(Object.keys(f.client.configure(url + '?x=1', key)), ['url']);
  f.client.changed();
  await f.client.syncNow();
  assert.deepEqual(f.requests, []);
  assert.equal(f.delay(), undefined);
  assert.equal(f.saved(), null);
});

test('offline queue survives a reload and pushes pending records on reconnect', async () => {
  const f = fixture();
  f.setOnline(false);
  f.complete();
  assert.deepEqual(f.client.configure(url, key), {});
  await new Promise(setImmediate);
  assert.equal(f.statuses.at(-1), 'offline');
  assert.deepEqual(f.saved().pushWatermark, {});
  assert.equal(f.delay(), 2000);
  await f.fireTimer();
  f.client.changed();
  assert.equal(f.delay(), 4000);
  assert.deepEqual(f.requests, []);

  const reopened = f.makeClient();
  f.setOnline(true);
  await reopened.syncNow();
  assert.equal(f.statuses.at(-1), 'synced');
  assert.deepEqual(f.requests[0].records.map(({ id }) => id), ['read', 'completion']);
  assert.equal(f.saved().lastSyncAt, now.toISOString());
  const { options } = f.requests[0];
  assert.equal(options.credentials, 'omit');
  assert.equal(options.referrerPolicy, 'no-referrer');
  assert.equal(options.headers['Content-Type'], 'text/plain;charset=UTF-8');
  assert.ok(options.signal instanceof AbortSignal);
});

test('retry backoff is capped and a network failure leaves the previous watermark', async () => {
  const f = fixture();
  f.setReply(() => { throw new TypeError('network failure'); });
  f.client.configure(url, key);
  await new Promise(setImmediate);
  for (let i = 0; i < 12; i++) await f.fireTimer();
  assert.equal(f.delay(), 300_000);
  assert.equal(f.statuses.at(-1), 'offline');
  assert.deepEqual(f.saved().pushWatermark, {});
});

test('watermark advances only on a complete acknowledgment', async () => {
  const f = fixture();
  f.setReply(() => ({ ok: true, json: async () => ({ ok: true, accepted: 0, records: [] }) }));
  f.client.configure(url, key);
  await new Promise(setImmediate);
  assert.equal(f.statuses.at(-1), 'check');
  assert.deepEqual(f.saved().pushWatermark, {});
  f.setReply(f.acknowledged);
  await f.fireTimer();
  assert.equal(Object.keys(f.saved().pushWatermark).length, 1);
  await f.client.syncNow();
  assert.equal(f.requests.at(-1).action, 'pull');
  assert.deepEqual(f.requests.at(-1).records, []);
});

test('requests serialize and edits during a request remain pending', async () => {
  const f = fixture();
  let release;
  f.setReply((records) => new Promise((resolve) => { release = () => resolve(f.acknowledged(records)); }));
  f.client.configure(url, key);
  const first = f.client.syncNow();
  assert.equal(first, f.client.syncNow());
  await Promise.resolve();
  assert.equal(f.requests.length, 1);
  f.complete();
  f.client.changed();
  release();
  await first;
  assert.equal(Object.keys(f.saved().pushWatermark).length, 1);
  f.setReply(f.acknowledged);
  await f.fireTimer();
  assert.deepEqual(f.requests[1].records.map(({ id }) => id), ['completion']);
  assert.equal(Object.keys(f.saved().pushWatermark).length, 2);
});

test('disconnect clears the credentials during an in-flight request without changing the garden', async () => {
  const f = fixture();
  let release;
  f.setReply((records) => new Promise((resolve) => { release = () => resolve(f.acknowledged(records)); }));
  f.client.configure(url, key);
  const running = f.client.syncNow();
  await Promise.resolve();
  assert.equal(f.client.disconnect(), true);
  release();
  await running;
  assert.equal(f.saved(), null);
  assert.equal(f.statuses.at(-1), 'disconnected');
  assert.equal(f.state().habits.length, 1);
  assert.equal(f.requests.length, 1);
});

test('settings stay in their own storage entry and outside the garden, backups, and wire records', async () => {
  const f = fixture();
  f.client.configure(url, key);
  await f.client.syncNow();
  assert.equal(f.saved().url, url);
  assert.equal(f.saved().key, key);
  for (const serialized of [JSON.stringify(f.state()), serializeBackup(f.state()), JSON.stringify(f.requests[0].records)]) {
    assert.ok(!serialized.includes(url));
    assert.ok(!serialized.includes(key));
    assert.ok(!serialized.includes('pushWatermark'));
    assert.ok(!serialized.includes('lastSyncAt'));
  }
});


test('another tab can disconnect while a sync is waiting for acknowledgment', async () => {
  const f = fixture();
  f.client.configure(url, key);
  await new Promise(setImmediate);
  const otherTab = f.makeClient();
  let release;
  f.setReply((records) => new Promise((resolve) => { release = () => resolve(f.acknowledged(records)); }));
  const inFlight = f.client.syncNow();
  await Promise.resolve();
  assert.equal(otherTab.disconnect(), true);
  release();
  await inFlight;
  assert.equal(f.saved(), null);
  f.client.storageChanged();
  assert.equal(f.statuses.at(-1), 'disconnected');
});

test('tabs sharing a device lock send sequentially and use the latest watermark', async () => {
  const f = fixture();
  f.client.configure(url, key);
  await new Promise(setImmediate);
  f.complete();
  let lock = Promise.resolve();
  const exclusive = (run) => (lock = lock.then(run));
  const a = f.makeClient(exclusive);
  const b = f.makeClient(exclusive);
  await Promise.all([a.syncNow(), b.syncNow()]);
  assert.deepEqual(f.requests.map(({ action }) => action), ['sync', 'sync', 'pull']);
  assert.deepEqual(f.requests[1].records.map(({ id }) => id), ['completion']);
  assert.deepEqual(f.requests[2].records, []);
});
