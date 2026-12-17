/**
 * Browser-side rolling archive for NOAA satellite cloud frames.
 *
 * Frames are stored as small JPEG cloud-mask blobs in IndexedDB so look-back
 * clouds survive reloads. If IndexedDB is unavailable, the caller keeps frames
 * in memory for the current page session.
 */

const DB_NAME = 'santa-tracker-clouds';
const DB_VERSION = 1;
const STORE_NAME = 'frames';

let dbPromise = null;

function openCloudArchiveDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'timeMs' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open cloud archive'));
    request.onblocked = () => reject(new Error('Cloud archive database is blocked'));
  });
  dbPromise.catch(() => {
    dbPromise = null;
  });
  return dbPromise;
}

function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Cloud archive transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('Cloud archive transaction aborted'));
  });
}

export async function readCloudArchive() {
  const db = await openCloudArchiveDb();
  const tx = db.transaction(STORE_NAME, 'readonly');
  const request = tx.objectStore(STORE_NAME).getAll();
  const records = await new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error || new Error('Could not read cloud archive'));
  });
  await transactionDone(tx);
  return records.filter((record) => record && Number.isFinite(record.timeMs) && record.blob);
}

export async function putCloudFrame(timeMs, blob) {
  const db = await openCloudArchiveDb();
  const tx = db.transaction(STORE_NAME, 'readwrite');
  tx.objectStore(STORE_NAME).put({ timeMs, blob });
  await transactionDone(tx);
}

export async function deleteCloudFrames(times) {
  if (!times.length) return;
  const db = await openCloudArchiveDb();
  const tx = db.transaction(STORE_NAME, 'readwrite');
  const store = tx.objectStore(STORE_NAME);
  for (const timeMs of times) store.delete(timeMs);
  await transactionDone(tx);
}
