import type { AssetProvenanceRecord, GameProjectSpec } from './unifiedContract';

/**
 * IndexedDB Persistent Project & Asset Vault (with safe in-memory fallback for Node/private browsers).
 * Tracks asset provenance, enforces storage quotas, and disposes decoded Blob URLs deterministically.
 */

export interface StoredVaultAsset {
  provenance: AssetProvenanceRecord;
  blobUrl?: string;
  base64Payload?: string;
}

export interface VaultStorageSnapshot {
  backend: 'indexeddb' | 'memory';
  projectCount: number;
  assetCount: number;
  totalAssetBytes: number;
  maxVaultBytes: number;
}

const DB_NAME = 'mungil_v7_vault';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';
const STORE_ASSETS = 'assets';
const MAX_VAULT_ASSETS = 64;
const MAX_VAULT_BYTES = 24 * 1024 * 1024;

class MungilIdbVault {
  private memoryProjects = new Map<string, GameProjectSpec>();
  private memoryAssets = new Map<string, StoredVaultAsset>();

  private hasIndexedDb(): boolean {
    return typeof indexedDB !== 'undefined';
  }

  private openDb(): Promise<IDBDatabase | null> {
    if (!this.hasIndexedDb()) return Promise.resolve(null);
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
            db.createObjectStore(STORE_PROJECTS, { keyPath: 'projectId' });
          }
          if (!db.objectStoreNames.contains(STORE_ASSETS)) {
            db.createObjectStore(STORE_ASSETS, { keyPath: 'provenance.assetId' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async saveProject(spec: GameProjectSpec): Promise<{ ok: boolean; backend: 'indexeddb' | 'memory' }> {
    this.memoryProjects.set(spec.projectId, spec);
    const db = await this.openDb();
    if (!db) return { ok: true, backend: 'memory' };

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_PROJECTS, 'readwrite');
        tx.objectStore(STORE_PROJECTS).put(spec);
        tx.oncomplete = () => {
          db.close();
          resolve({ ok: true, backend: 'indexeddb' });
        };
        tx.onerror = () => {
          db.close();
          resolve({ ok: true, backend: 'memory' });
        };
      } catch {
        db.close();
        resolve({ ok: true, backend: 'memory' });
      }
    });
  }

  async listProjects(): Promise<GameProjectSpec[]> {
    const db = await this.openDb();
    if (!db) {
      return Array.from(this.memoryProjects.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    }

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_PROJECTS, 'readonly');
        const req = tx.objectStore(STORE_PROJECTS).getAll();
        req.onsuccess = () => {
          db.close();
          const list = Array.isArray(req.result) ? (req.result as GameProjectSpec[]) : [];
          resolve(list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
        };
        req.onerror = () => {
          db.close();
          resolve(Array.from(this.memoryProjects.values()));
        };
      } catch {
        db.close();
        resolve(Array.from(this.memoryProjects.values()));
      }
    });
  }

  async saveAsset(asset: StoredVaultAsset): Promise<{ ok: boolean; reason?: string; backend: 'indexeddb' | 'memory' }> {
    if (asset.provenance.byteSize > 8 * 1024 * 1024) {
      return { ok: false, reason: 'Single asset exceeds 8 MB vault quota.', backend: 'memory' };
    }
    const currentAssets = await this.listAssets();
    const totalBytes = currentAssets.reduce((acc, a) => acc + a.provenance.byteSize, 0) + asset.provenance.byteSize;
    if (currentAssets.length >= MAX_VAULT_ASSETS || totalBytes > MAX_VAULT_BYTES) {
      return { ok: false, reason: 'Vault quota full (max 64 assets / 24 MB). Dispose old assets first.', backend: 'memory' };
    }

    const cleanRecord: StoredVaultAsset = {
      ...asset,
      provenance: { ...asset.provenance, disposed: false },
    };
    this.memoryAssets.set(cleanRecord.provenance.assetId, cleanRecord);
    const db = await this.openDb();
    if (!db) return { ok: true, backend: 'memory' };

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_ASSETS, 'readwrite');
        tx.objectStore(STORE_ASSETS).put(cleanRecord);
        tx.oncomplete = () => {
          db.close();
          resolve({ ok: true, backend: 'indexeddb' });
        };
        tx.onerror = () => {
          db.close();
          resolve({ ok: true, backend: 'memory' });
        };
      } catch {
        db.close();
        resolve({ ok: true, backend: 'memory' });
      }
    });
  }

  async listAssets(): Promise<StoredVaultAsset[]> {
    const db = await this.openDb();
    if (!db) return Array.from(this.memoryAssets.values());
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_ASSETS, 'readonly');
        const req = tx.objectStore(STORE_ASSETS).getAll();
        req.onsuccess = () => {
          db.close();
          resolve(Array.isArray(req.result) ? (req.result as StoredVaultAsset[]) : []);
        };
        req.onerror = () => {
          db.close();
          resolve(Array.from(this.memoryAssets.values()));
        };
      } catch {
        db.close();
        resolve(Array.from(this.memoryAssets.values()));
      }
    });
  }

  /**
   * Deterministic lifecycle cleanup: revokes Blob URLs, clears base64 payloads, and removes store entry.
   */
  async disposeAsset(assetId: string): Promise<{ disposed: boolean; revokedUrl: boolean }> {
    let revokedUrl = false;
    const mem = this.memoryAssets.get(assetId);
    if (mem) {
      if (mem.blobUrl && mem.blobUrl.startsWith('blob:') && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        try {
          URL.revokeObjectURL(mem.blobUrl);
          revokedUrl = true;
        } catch {
          // ignore
        }
      }
      mem.provenance.disposed = true;
      mem.base64Payload = undefined;
      this.memoryAssets.delete(assetId);
    }

    const db = await this.openDb();
    if (!db) return { disposed: Boolean(mem), revokedUrl };

    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_ASSETS, 'readwrite');
        tx.objectStore(STORE_ASSETS).delete(assetId);
        tx.oncomplete = () => {
          db.close();
          resolve({ disposed: true, revokedUrl });
        };
        tx.onerror = () => {
          db.close();
          resolve({ disposed: Boolean(mem), revokedUrl });
        };
      } catch {
        db.close();
        resolve({ disposed: Boolean(mem), revokedUrl });
      }
    });
  }

  async getStats(): Promise<VaultStorageSnapshot> {
    const [projects, assets] = await Promise.all([this.listProjects(), this.listAssets()]);
    return {
      backend: this.hasIndexedDb() ? 'indexeddb' : 'memory',
      projectCount: projects.length,
      assetCount: assets.length,
      totalAssetBytes: assets.reduce((sum, a) => sum + (a.provenance?.byteSize ?? 0), 0),
      maxVaultBytes: MAX_VAULT_BYTES,
    };
  }
}

export const projectVault = new MungilIdbVault();
