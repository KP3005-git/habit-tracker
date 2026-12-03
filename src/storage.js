import { createEmptyState } from './state.js';

const databaseName = 'habit-tracker';
const storeName = 'documents';
const key = 'habit-tracker-state';

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function updateDocument(database, update) {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, 'readwrite');
    const store = transaction.objectStore(storeName);
    const request = store.get(key);
    let state;
    let updateError;
    request.onsuccess = () => {
      try {
        state = update(request.result);
        if (state !== request.result) store.put(state, key);
      } catch (error) {
        updateError = error;
        transaction.abort();
      }
    };
    transaction.oncomplete = () => resolve(state);
    transaction.onabort = () => reject(updateError ?? transaction.error);
  });
}

function readFallback() {
  return JSON.parse(localStorage.getItem(key));
}

export async function openStore(create = createEmptyState) {
  const database = await openDatabase().catch(() => null);
  if (database) {
    try {
      // Import an earlier fallback document only when IndexedDB has no state.
      const state = await updateDocument(database, (saved) => {
        if (saved) return saved;
        let fallback;
        try {
          fallback = readFallback();
        } catch {
          // IndexedDB can still be used if localStorage is unavailable.
        }
        return fallback ?? create();
      });
      return { state, update: (change) => updateDocument(database, change) };
    } catch {
      database.close();
    }
  }

  const state = readFallback() ?? create();
  localStorage.setItem(key, JSON.stringify(state));
  return {
    state,
    async update(change) {
      const next = change(readFallback() ?? state);
      localStorage.setItem(key, JSON.stringify(next));
      return next;
    },
  };
}
