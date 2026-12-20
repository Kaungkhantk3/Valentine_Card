// [wp3] Tiny IndexedDB key/value helper for draft photo blobs (no deps).
// Every call resolves (never throws): storage is best-effort, the editor
// keeps working without it (private mode, quota, old browsers).

const DB_NAME = "card-editor";
const STORE = "photos";

export type BlobRecord = {
  key: string;
  draftId: string;
  blob: Blob;
  type: string;
  savedAt: number;
};

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") return resolve(null);
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) {
          req.result.createObjectStore(STORE, { keyPath: "key" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function run<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | undefined> {
  return openDb().then(
    (db) =>
      new Promise<T | undefined>((resolve) => {
        if (!db) return resolve(undefined);
        try {
          const tx = db.transaction(STORE, mode);
          const req = fn(tx.objectStore(STORE));
          tx.oncomplete = () => resolve(req ? req.result : undefined);
          tx.onerror = () => resolve(undefined);
          tx.onabort = () => resolve(undefined);
        } catch {
          resolve(undefined);
        }
      }),
  );
}

export function putBlob(rec: BlobRecord): Promise<unknown> {
  return run("readwrite", (s) => s.put(rec));
}

export async function getBlob(key: string): Promise<BlobRecord | undefined> {
  return (await run<BlobRecord>("readonly", (s) => s.get(key))) ?? undefined;
}

export async function listBlobs(): Promise<BlobRecord[]> {
  return (await run<BlobRecord[]>("readonly", (s) => s.getAll())) ?? [];
}

export function deleteBlobs(keys: string[]): Promise<unknown> {
  if (keys.length === 0) return Promise.resolve();
  return run("readwrite", (s) => {
    keys.forEach((k) => s.delete(k));
  });
}
