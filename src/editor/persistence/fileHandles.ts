import type { EditorAsset } from '../projectTypes';

type FilePickerAcceptType = { description?: string; accept: Record<string, string[]> };
type FilePickerOptions = { multiple?: boolean; types?: FilePickerAcceptType[] };
type PermissionMode = { mode: 'read' };
export type FileSystemFileHandleLike = {
  kind: 'file';
  name: string;
  getFile: () => Promise<File>;
  queryPermission?: (descriptor?: PermissionMode) => Promise<PermissionState>;
  requestPermission?: (descriptor?: PermissionMode) => Promise<PermissionState>;
};

const dbName = 'cvy-video-editor-handles';
const storeName = 'asset-handles';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('无法打开素材授权存储'));
  });
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    let result = undefined as T;
    const tx = db.transaction(storeName, mode);
    const request = run(tx.objectStore(storeName));
    request.onsuccess = () => result = request.result;
    request.onerror = () => {
      db.close();
      reject(request.error || new Error('素材授权存储失败'));
    };
    tx.oncomplete = () => {
      db.close();
      resolve(result);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('素材授权事务失败'));
    };
  });
}

export function supportsFileSystemAccess(): boolean {
  return typeof window !== 'undefined' && 'showOpenFilePicker' in window && typeof indexedDB !== 'undefined';
}

export async function pickAssetFiles(): Promise<Array<{ file: File; handle: FileSystemFileHandleLike }>> {
  const picker = (window as Window & { showOpenFilePicker?: (options?: FilePickerOptions) => Promise<FileSystemFileHandleLike[]> }).showOpenFilePicker;
  if (!picker) return [];
  const handles = await picker({
    multiple: true,
    types: [{
      description: '媒体与字幕素材',
      accept: {
        'video/*': ['.mp4', '.m4v', '.webm', '.mov', '.qt', '.mkv', '.m4s', '.ts', '.mts', '.m2ts', '.mpeg', '.mpg', '.avi', '.flv', '.ogv', '.3gp', '.3g2'],
        'audio/*': ['.mp3', '.wav', '.wave', '.m4a', '.aac', '.adts', '.ogg', '.oga', '.opus', '.weba', '.flac', '.aif', '.aiff', '.alac', '.caf', '.wma', '.amr', '.ac3', '.mka'],
        'text/*': ['.srt', '.vtt', '.ass', '.txt']
      }
    }]
  });
  return Promise.all(handles.filter(handle => handle.kind === 'file').map(async handle => ({ file: await handle.getFile(), handle })));
}

export async function saveAssetHandle(assetId: string, handle: FileSystemFileHandleLike): Promise<void> {
  try {
    await withStore('readwrite', store => store.put(handle, assetId));
  } catch {
    // File handles are a convenience cache; import still works without them.
  }
}

async function readAssetHandle(assetId: string): Promise<FileSystemFileHandleLike | null> {
  try {
    return (await withStore('readonly', store => store.get(assetId))) || null;
  } catch {
    return null;
  }
}

async function ensureReadPermission(handle: FileSystemFileHandleLike): Promise<boolean> {
  if (!handle.queryPermission || !handle.requestPermission) return true;
  if (await handle.queryPermission({ mode: 'read' }) === 'granted') return true;
  return await handle.requestPermission({ mode: 'read' }) === 'granted';
}

export async function restoreAssetsFromHandles(assets: EditorAsset[]): Promise<{ assets: EditorAsset[]; restored: number }> {
  let restored = 0;
  const next = await Promise.all(assets.map(async asset => {
    try {
      if (!asset.missing) return asset;
      const handle = await readAssetHandle(asset.id);
      if (!handle || !await ensureReadPermission(handle)) return asset;
      const file = await handle.getFile();
      if (file.name !== asset.name || file.size !== asset.size) return asset;
      if (asset.url) URL.revokeObjectURL(asset.url);
      restored += 1;
      return { ...asset, file, url: URL.createObjectURL(file), lastModified: file.lastModified, missing: false };
    } catch {
      return asset;
    }
  }));
  return { assets: next, restored };
}
