/**
 * What a backup is: the manifest inside the zip, which files belong, and the
 * checks an import runs before anything is touched. Pure — safe to import
 * from tests.
 */
import { toDayKey } from '@/lib/dates';

export const BACKUP_APP = 'my-closet';
/** The zip's layout. Raise it when an older app could no longer read the result. */
export const BACKUP_FORMAT = 1;
export const MANIFEST_NAME = 'manifest.json';
export const DATABASE_ENTRY = 'my-closet.db';
/** Image folders under documents/, as they appear in the zip. */
export const IMAGE_FOLDERS = ['items', 'outfits', 'wishlist', 'logs'] as const;

export type BackupCounts = {
  wardrobes: number;
  items: number;
  outfits: number;
  wearLogs: number;
  trips: number;
  wishlist: number;
  images: number;
};

export type BackupManifest = {
  app: typeof BACKUP_APP;
  format: number;
  appVersion: string;
  /** How many migrations the database has been through. */
  schemaVersion: number;
  /** ISO 8601. */
  createdAt: string;
  counts: BackupCounts;
};

export function buildManifest(input: {
  appVersion: string;
  schemaVersion: number;
  now: Date;
  counts: BackupCounts;
}): BackupManifest {
  const { appVersion, schemaVersion, now, counts } = input;
  return { app: BACKUP_APP, format: BACKUP_FORMAT, appVersion, schemaVersion, createdAt: now.toISOString(), counts };
}

/** "my-closet-2026-10-05.zip" */
export const backupFileName = (now: Date) => `my-closet-${toDayKey(now)}.zip`;

/** Why a file can't be imported. */
export type ImportProblem =
  'not_zip' | 'not_backup' | 'bad_manifest' | 'newer' | 'no_database' | 'damaged' | 'no_space' | 'failed';

export const IMPORT_PROBLEM_COPY: Record<ImportProblem, string> = {
  not_zip: 'That file isn’t a zip, or it didn’t download completely.',
  not_backup: 'That zip isn’t a My Closet backup.',
  bad_manifest: 'This backup’s details can’t be read, so it’s not safe to import.',
  newer: 'This backup was made by a newer version of My Closet. Update the app, then try again.',
  no_database: 'This backup has no closet in it.',
  damaged: 'This backup is damaged. Nothing on this phone was changed.',
  no_space: 'There isn’t enough free space on this phone to unpack it.',
  failed: 'The import didn’t finish. Nothing on this phone was changed.',
};

export class ImportError extends Error {
  constructor(
    readonly problem: ImportProblem,
    detail?: string,
  ) {
    super(detail ?? IMPORT_PROBLEM_COPY[problem]);
    this.name = 'ImportError';
  }
}

const COUNT_KEYS = ['wardrobes', 'items', 'outfits', 'wearLogs', 'trips', 'wishlist', 'images'] as const;
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

/**
 * Reads and checks a manifest against this app: ours, a layout and a database
 * no newer than we know. An older database is fine; it's migrated on import.
 */
export function readManifest(text: string, schemaVersion: number): BackupManifest {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ImportError('bad_manifest');
  }
  if (typeof raw !== 'object' || raw === null) throw new ImportError('bad_manifest');
  const m = raw as Record<string, unknown>;
  if (m.app !== BACKUP_APP) throw new ImportError('not_backup');
  if (!isCount(m.format) || m.format < 1 || !isCount(m.schemaVersion) || m.schemaVersion < 1)
    throw new ImportError('bad_manifest');
  if (m.format > BACKUP_FORMAT || m.schemaVersion > schemaVersion) throw new ImportError('newer');
  const counts = m.counts as Record<string, unknown> | null | undefined;
  if (typeof counts !== 'object' || counts === null || !COUNT_KEYS.every((k) => isCount(counts[k])))
    throw new ImportError('bad_manifest');
  if (typeof m.createdAt !== 'string' || Number.isNaN(Date.parse(m.createdAt))) throw new ImportError('bad_manifest');
  return {
    app: BACKUP_APP,
    format: m.format,
    appVersion: typeof m.appVersion === 'string' ? m.appVersion : '?',
    schemaVersion: m.schemaVersion,
    createdAt: m.createdAt,
    counts: Object.fromEntries(COUNT_KEYS.map((k) => [k, counts[k]])) as BackupCounts,
  };
}

export type EntryKind = 'manifest' | 'database' | 'image' | 'ignored';

/** One path segment we could have written: letters, digits, dots, dashes, underscores; never "." or "..". */
const SAFE_SEGMENT = /^(?!\.)[A-Za-z0-9._-]{1,128}$/;

/**
 * What a path in the zip is. Only our own layout is ever unpacked: a path
 * that climbs out of its folder, is absolute or uses odd characters is
 * ignored, as are extras like macOS's __MACOSX folder.
 */
export function entryKind(path: string): EntryKind {
  if (path === MANIFEST_NAME) return 'manifest';
  if (path === DATABASE_ENTRY) return 'database';
  const segments = path.split('/');
  const folder = segments[0] as (typeof IMAGE_FOLDERS)[number];
  if (segments.length < 2 || segments.length > 3 || !IMAGE_FOLDERS.includes(folder)) return 'ignored';
  return segments.every((s) => SAFE_SEGMENT.test(s)) ? 'image' : 'ignored';
}

/** "36 pieces, 6 outfits and 214 days logged" */
export function countsLine(c: BackupCounts): string {
  const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
  return `${n(c.items, 'piece')}, ${n(c.outfits, 'outfit')} and ${n(c.wearLogs, 'day')} logged`;
}

/** "840 KB", "12 MB", "1.4 GB" */
export function sizeLabel(bytes: number): string {
  if (bytes < 1_000_000) return `${Math.max(1, Math.round(bytes / 1000))} KB`;
  if (bytes < 1_000_000_000) return `${Math.round(bytes / 1_000_000)} MB`;
  return `${(bytes / 1_000_000_000).toFixed(1)} GB`;
}
