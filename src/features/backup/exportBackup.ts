import Constants from 'expo-constants';
import { File, FileMode, Paths } from 'expo-file-system';
import { strToU8 } from 'fflate';

import { db, sqlite } from '@/db/client';

import { countRows, SCHEMA_VERSION } from './database';
import { breathe, chunksOf, deleteQuietly, storedImages } from './files';
import {
  backupFileName,
  buildManifest,
  DATABASE_ENTRY,
  entryKind,
  MANIFEST_NAME,
  type BackupManifest,
} from './manifest';
import { createZipWriter } from './zip';

export type Backup = { uri: string; name: string; bytes: number; manifest: BackupManifest };

/** Roughly how big the zip will be: photos don't compress. */
export function estimateBackupBytes(): number {
  return storedImages().reduce((sum, i) => sum + i.file.size, new File(`file://${sqlite.databasePath}`).size);
}

/**
 * Writes the whole closet to a zip in the cache: manifest, database, and every
 * photo. The write-ahead log is folded into the database file first, and that
 * file is read in one go, so the copy is a consistent moment in time.
 */
export async function createBackup(onProgress: (share: number) => void, now = new Date()): Promise<Backup> {
  const images = storedImages().filter((i) => entryKind(i.path) === 'image');
  const name = backupFileName(now);
  const out = new File(Paths.cache, name);
  deleteQuietly(out);
  out.create();
  const handle = out.open(FileMode.WriteOnly);
  try {
    const zip = createZipWriter((bytes) => handle.writeBytesSync(bytes));
    const manifest = buildManifest({
      appVersion: Constants.expoConfig?.version ?? '1.0.0',
      schemaVersion: SCHEMA_VERSION,
      now,
      counts: { ...countRows(db), images: images.length },
    });
    zip.add(MANIFEST_NAME, [strToU8(JSON.stringify(manifest, null, 2))]);
    sqlite.execSync('PRAGMA wal_checkpoint(TRUNCATE)');
    zip.add(DATABASE_ENTRY, chunksOf(new File(`file://${sqlite.databasePath}`)));
    for (const [i, image] of images.entries()) {
      zip.add(image.path, chunksOf(image.file), { store: true });
      if (i % 4 === 3) {
        onProgress((i + 1) / images.length);
        await breathe();
      }
    }
    zip.end();
    handle.close();
    onProgress(1);
    return { uri: out.uri, name, bytes: out.size, manifest };
  } catch (error) {
    handle.close();
    deleteQuietly(out);
    throw error;
  }
}

/** Opens the share sheet. Loaded on demand, so a build without the native module only fails here. */
export async function shareBackup(backup: Pick<Backup, 'uri'>): Promise<void> {
  const Sharing = await import('expo-sharing');
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing isn’t available');
  await Sharing.shareAsync(backup.uri, {
    mimeType: 'application/zip',
    UTI: 'public.zip-archive',
    dialogTitle: 'Save your closet',
  });
}
