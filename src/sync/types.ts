export interface DocRow { key: string; data: unknown; version: number; updated_by?: string | null; updated_at?: string }
export type DocChange = (DocRow & { deleted?: false }) | { key: string; deleted: true; version: number; updated_by?: string | null };
export type SaveResult =
  | { ok: true; version: number }
  | { ok: false; conflict: true; version: number; data: unknown }
  | { ok: false; error: 'forbidden' | 'too_large' | 'network' | string };

export interface RemoteAudit { ts: string; user: string; area: string; field: string; from: string; to: string }
export interface RemoteVersion { id: string; ts: string; label: string; approver: string; changeLog: string; snapshot: unknown }

/** Everything the sync engine needs from a server. SupabaseBackend is the real one; MemoryBackend is for tests. */
export interface SyncBackend {
  fetchDocs(org: string): Promise<DocRow[]>;
  saveDoc(org: string, key: string, data: unknown, expected: number): Promise<SaveResult>;
  deleteDoc(org: string, key: string, expected: number): Promise<SaveResult>;
  subscribe(org: string, onChange: (c: DocChange) => void, onState?: (s: 'live' | 'down') => void): () => void;
  fetchAudit(org: string, limit: number): Promise<RemoteAudit[]>;
  pushAudit(org: string, entries: RemoteAudit[]): Promise<void>;
  fetchVersions(org: string): Promise<RemoteVersion[]>;
  pushVersion(org: string, v: RemoteVersion): Promise<void>;
}

export type SyncState = 'off' | 'signed-out' | 'connecting' | 'online' | 'syncing' | 'offline' | 'error';
