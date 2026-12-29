import type {
  AnimationSet,
  CharacterAsset,
  CharacterSlot,
  SavedLibraryItem,
  SavedLibraryRecord,
  SharedCloudLink,
  ViewerSettings,
} from '../types';
import { serializeShowcaseBundle } from '../engine/spriteAtlas';

const DB_NAME = 'spritewalk_personal_library';
const DB_VERSION = 2;
const STORE_NAME = 'projects';
const LINKS_STORE_NAME = 'shared_links';
const LAST_PROJECT_KEY = 'spritewalk_last_project_id';
const AUTOSAVE_ENABLED_KEY = 'spritewalk_autosave_enabled';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not supported in this browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(LINKS_STORE_NAME)) {
        const linkStore = db.createObjectStore(LINKS_STORE_NAME, { keyPath: 'id' });
        linkStore.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open local library database.'));
  });
}

export function getLastOpenedProjectId(): string | null {
  try {
    return window.localStorage.getItem(LAST_PROJECT_KEY);
  } catch {
    return null;
  }
}

export function setLastOpenedProjectId(id: string | null): void {
  try {
    if (id) window.localStorage.setItem(LAST_PROJECT_KEY, id);
    else window.localStorage.removeItem(LAST_PROJECT_KEY);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function getAutoSaveEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(AUTOSAVE_ENABLED_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

export function setAutoSaveEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(AUTOSAVE_ENABLED_KEY, String(enabled));
  } catch {
    // Ignore
  }
}

function stripBundle(rec: SavedLibraryRecord): SavedLibraryItem {
  const { bundle: _bundle, ...meta } = rec;
  void _bundle;
  return meta;
}

export function createAssetThumbnailDataUrl(asset: CharacterAsset): string {
  const firstFrame = asset.clips[0]?.frames[0];
  if (!firstFrame) return '';
  const maxDim = 96;
  const scale = Math.max(1, Math.min(4, Math.floor(maxDim / Math.max(firstFrame.width, firstFrame.height, 1))));
  const w = Math.max(1, firstFrame.width * scale);
  const h = Math.max(1, firstFrame.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(firstFrame.canvas, 0, 0, firstFrame.width, firstFrame.height, 0, 0, w, h);
  }
  return canvas.toDataURL('image/png');
}

export async function listLibraryItems(): Promise<SavedLibraryItem[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const records = (req.result as SavedLibraryRecord[]) ?? [];
      const items = records
        .map(stripBundle)
        .sort((a, b) => b.updatedAt - a.updatedAt);
      resolve(items);
    };
    req.onerror = () => reject(req.error ?? new Error('Failed to read saved projects.'));
  });
}

export async function getLibraryRecord(id: string): Promise<SavedLibraryRecord | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(id);
    req.onsuccess = () => resolve((req.result as SavedLibraryRecord | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error('Failed to load project from library.'));
  });
}

export async function saveProjectToLibrary(params: {
  id?: string;
  name?: string;
  asset: CharacterAsset;
  sets: AnimationSet[];
  activeSetId: string;
  characters?: CharacterSlot[];
  activeCharacterId?: string;
  settings: ViewerSettings;
}): Promise<SavedLibraryItem> {
  const { id, asset, sets, activeSetId, characters, activeCharacterId, settings } = params;
  const finalName = (params.name ?? asset.name).trim() || 'Untitled Sprite';
  const now = Date.now();

  const existing = id ? await getLibraryRecord(id) : null;
  const recordId = existing?.id ?? `proj-${now}-${Math.random().toString(36).slice(2, 7)}`;

  const bundle = serializeShowcaseBundle(
    { ...asset, name: finalName },
    sets,
    activeSetId,
    settings,
    {
      preserveAllFrames: true,
      projectName: finalName,
      characters,
      activeCharacterId,
    }
  );

  const thumbDataUrl = createAssetThumbnailDataUrl(asset);
  const byteSize = new Blob([JSON.stringify(bundle)]).size;
  const charList = characters && characters.length > 0 ? characters : null;
  const totalClips = charList
    ? charList.reduce((sum, ch) => sum + ch.asset.clips.length, 0)
    : asset.clips.length;
  const totalSets = charList
    ? charList.reduce((sum, ch) => sum + ch.sets.length, 0)
    : sets.length;

  const record: SavedLibraryRecord = {
    id: recordId,
    name: finalName,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    frameWidth: asset.frameWidth,
    frameHeight: asset.frameHeight,
    clipCount: totalClips,
    setCount: totalSets,
    characterCount: charList ? charList.length : 1,
    mode: settings.mode,
    thumbDataUrl,
    byteSize,
    bundle,
  };

  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve(stripBundle(record));
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save project to library.'));
  });
}

export async function renameLibraryProject(id: string, name: string): Promise<SavedLibraryItem | null> {
  const trimmed = name.trim();
  if (!trimmed) return null;
  const existing = await getLibraryRecord(id);
  if (!existing) return null;

  const updated: SavedLibraryRecord = {
    ...existing,
    name: trimmed,
    updatedAt: Date.now(),
    bundle: {
      ...existing.bundle,
      name: trimmed,
    },
  };

  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(updated);
    tx.oncomplete = () => resolve(stripBundle(updated));
    tx.onerror = () => reject(tx.error ?? new Error('Failed to rename project.'));
  });
}

export async function duplicateLibraryProject(id: string): Promise<SavedLibraryItem | null> {
  const existing = await getLibraryRecord(id);
  if (!existing) return null;
  const now = Date.now();
  const copyName = `${existing.name} Copy`;
  const copy: SavedLibraryRecord = {
    ...existing,
    id: `proj-${now}-${Math.random().toString(36).slice(2, 7)}`,
    name: copyName,
    createdAt: now,
    updatedAt: now,
    bundle: {
      ...existing.bundle,
      name: copyName,
    },
  };

  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(copy);
    tx.oncomplete = () => resolve(stripBundle(copy));
    tx.onerror = () => reject(tx.error ?? new Error('Failed to duplicate project.'));
  });
}

export async function deleteLibraryProject(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete project.'));
  });
}

export async function exportAllLibraryProjects(): Promise<SavedLibraryRecord[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      const records = (req.result as SavedLibraryRecord[]) ?? [];
      resolve(records.sort((a, b) => b.updatedAt - a.updatedAt));
    };
    req.onerror = () => reject(req.error ?? new Error('Failed to export library backup.'));
  });
}

export async function deleteLibraryProjects(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    for (const id of ids) {
      store.delete(id);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete selected projects.'));
  });
}

export async function listSharedCloudLinks(): Promise<SharedCloudLink[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(LINKS_STORE_NAME, 'readonly');
    const req = tx.objectStore(LINKS_STORE_NAME).getAll();
    req.onsuccess = () => {
      const items = ((req.result as SharedCloudLink[]) ?? []).sort(
        (a, b) => b.createdAt - a.createdAt
      );
      resolve(items);
    };
    req.onerror = () => reject(req.error ?? new Error('Failed to read shared links.'));
  });
}

export async function saveSharedCloudLink(link: SharedCloudLink): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(LINKS_STORE_NAME, 'readwrite');
    tx.objectStore(LINKS_STORE_NAME).put(link);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save shared link record.'));
  });
}

export async function removeSharedCloudLinkRecord(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(LINKS_STORE_NAME, 'readwrite');
    tx.objectStore(LINKS_STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to remove shared link record.'));
  });
}

export async function importLibraryRecords(records: SavedLibraryRecord[]): Promise<number> {
  const valid = records.filter(
    (r) =>
      r &&
      typeof r.id === 'string' &&
      typeof r.name === 'string' &&
      r.bundle &&
      typeof r.bundle.atlasDataUrl === 'string' &&
      Array.isArray(r.bundle.clips)
  );
  if (valid.length === 0) return 0;

  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    for (const rec of valid) {
      store.put(rec);
    }
    tx.oncomplete = () => resolve(valid.length);
    tx.onerror = () => reject(tx.error ?? new Error('Failed to import library backup.'));
  });
}
