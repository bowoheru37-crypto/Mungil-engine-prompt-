export interface BinaryVaultEntry {
  key: string;
  mime: string;
  bytes: Uint8Array;
  updatedAt: number;
}

const DB_NAME = 'mungil_v7_vault';
const STORE_NAME = 'binary_assets';
const memoryFallback = new Map<string, BinaryVaultEntry>();

function openVaultDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function putVaultBinary(key: string, bytes: Uint8Array, mime = 'application/octet-stream'): Promise<boolean> {
  const safeKey = key.slice(0, 128);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const record: BinaryVaultEntry = {
    key: safeKey,
    mime,
    bytes: copy,
    updatedAt: Date.now(),
  };
  memoryFallback.set(safeKey, record);

  const db = await openVaultDb();
  if (!db) return true;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(true);
      };
    } catch {
      db.close();
      resolve(true);
    }
  });
}

export async function getVaultBinary(key: string): Promise<BinaryVaultEntry | null> {
  const safeKey = key.slice(0, 128);
  const db = await openVaultDb();
  if (!db) return memoryFallback.get(safeKey) ?? null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(safeKey);
      req.onsuccess = () => {
        db.close();
        const result = req.result as BinaryVaultEntry | undefined;
        resolve(result ?? memoryFallback.get(safeKey) ?? null);
      };
      req.onerror = () => {
        db.close();
        resolve(memoryFallback.get(safeKey) ?? null);
      };
    } catch {
      db.close();
      resolve(memoryFallback.get(safeKey) ?? null);
    }
  });
}

export async function deleteVaultBinary(key: string): Promise<void> {
  const safeKey = key.slice(0, 128);
  memoryFallback.delete(safeKey);
  const db = await openVaultDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(safeKey);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}
