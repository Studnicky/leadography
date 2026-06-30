/**
 * Ambient module declaration for IDBBatchAtomicVFS, which is not included
 * in wa-sqlite's upstream type definitions.
 *
 * IDBBatchAtomicVFS is an async VFS implementation that persists SQLite pages
 * to IndexedDB. It requires the wa-sqlite-async WASM build and a browser
 * environment (navigator.locks, indexedDB).
 *
 * This declaration implements SQLiteVFS directly (rather than extending
 * VFS.Base) because VFS.Base's xRead/xWrite signatures use pData: {size,value}
 * which is incompatible with SQLiteVFS's pData: Uint8Array — an inconsistency
 * in wa-sqlite's own type declarations. At runtime both resolve to Uint8Array.
 */
declare module 'wa-sqlite/src/examples/IDBBatchAtomicVFS.js' {
  interface IDBBatchAtomicVFSOptions {
    readonly durability?: 'default' | 'relaxed' | 'strict';
    readonly purge?: 'deferred' | 'manual';
    readonly purgeAtLeast?: number;
  }

  export class IDBBatchAtomicVFS implements SQLiteVFS {
    /** VFS name; equals the idbDatabaseName constructor argument. */
    name: string;
    mxPathName?: number;
    constructor(idbDatabaseName?: string, options?: IDBBatchAtomicVFSOptions);
    close(): Promise<void>;
    xClose(fileId: number): number;
    xRead(fileId: number, pData: Uint8Array, iOffset: number): number;
    xWrite(fileId: number, pData: Uint8Array, iOffset: number): number;
    xTruncate(fileId: number, iSize: number): number;
    xSync(fileId: number, flags: number): number;
    xFileSize(fileId: number, pSize64: DataView): number;
    xLock(fileId: number, flags: number): number;
    xUnlock(fileId: number, flags: number): number;
    xCheckReservedLock(fileId: number, pResOut: DataView): number;
    xFileControl(fileId: number, flags: number, pOut: DataView): number;
    xDeviceCharacteristics(fileId: number): number;
    xOpen(name: string | null, fileId: number, flags: number, pOutFlags: DataView): number;
    xDelete(name: string, syncDir: number): number;
    xAccess(name: string, flags: number, pResOut: DataView): number;
  }
}
