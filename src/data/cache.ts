// IndexedDB cache for OpenF1 responses, so repeat views don't hit the API.
// Every call is wrapped: if IndexedDB is unavailable (private window, blocked
// storage) the app still works, it just fetches again.

const DB_NAME = 'ers-lab';
const STORE = 'responses';

interface Entry {
  url: string;
  saved: number; // ms epoch
  expires: number | null; // ms epoch, null = never
  data: unknown;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function open(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'url' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

export async function cacheGet<T>(url: string): Promise<T | undefined> {
  const db = await open();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(url);
      req.onsuccess = () => {
        const e = req.result as Entry | undefined;
        if (!e || (e.expires !== null && e.expires < Date.now())) resolve(undefined);
        else resolve(e.data as T);
      };
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

/** Read even an expired entry (used to explain failures while OpenF1 is unreachable). */
export async function cacheGetStale<T>(url: string): Promise<T | undefined> {
  const db = await open();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(url);
      req.onsuccess = () => resolve((req.result as Entry | undefined)?.data as T | undefined);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

export async function cachePut(url: string, data: unknown, ttlMs: number | null): Promise<void> {
  const db = await open();
  if (!db) return;
  const now = Date.now();
  const entry: Entry = { url, saved: now, expires: ttlMs === null ? null : now + ttlMs, data };
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function cacheClear(): Promise<void> {
  const db = await open();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
