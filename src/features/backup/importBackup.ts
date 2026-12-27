/**
 * Restoring a backup. Nothing the app uses is touched until the whole zip has
 * been unpacked and checked in a staging folder:
 *
 *  1. inspect: the manifest is ours and no newer than this app.
 *  2. stage: unpack (checksums verified), check the database, bring an older
 *     one up to date.
 *  3. swap: today's photo folders step aside, the staged ones move in, and the
 *     database is replaced in one SQLite transaction. Any failure puts the old
 *     folders back.
 *
 * If the app dies mid-swap, `finishInterruptedImport` settles it at the next
 * launch: forward if the database had been replaced, back if it hadn't.
 */
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/expo-sqlite';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import { reloadAppAsync } from 'expo';
import { Directory, File, FileMode, Paths } from 'expo-file-system';
import { backupDatabaseSync, openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite';
import Storage from 'expo-sqlite/kv-store';

import { sqlite } from '@/db/client';
import migrations from '@/db/migrations/migrations';
import { rewriteImageUris } from '@/db/repair-image-uris';
import * as schema from '@/db/schema';
import { IMAGE_FOLDERS, ownImageUri } from '@/lib/image-uris';
import { cancelAllLocal } from '@/lib/notifications';

import { countRows, SCHEMA_VERSION } from './database';
import { breathe, deleteQuietly, discardPicked, freshDirectory, openZip } from './files';
import { DATABASE_ENTRY, entryKind, ImportError, readManifest, type BackupManifest } from './manifest';
import { extractEntry, listEntries, readText, ZipError, type ZipEntry } from './zip';

export type PickedBackup = { file: File; name: string; manifest: BackupManifest; entries: ZipEntry[]; bytes: number };

/** Opens the system file picker. Null if it was closed without a choice. */
export async function pickBackup(): Promise<PickedBackup | null> {
  // Loaded on demand, so a build without the native module only fails here.
  const DocumentPicker = await import('expo-document-picker');
  const result = await DocumentPicker.getDocumentAsync({
    // Some providers report zips under other types, so the contents decide, not the type.
    type: ['application/zip', 'application/x-zip-compressed', 'application/octet-stream'],
    copyToCacheDirectory: true,
  });
  const asset = result.canceled ? null : result.assets[0];
  if (!asset) return null;
  const file = new File(asset.uri);
  try {
    return inspectBackup(file, asset.name);
  } catch (error) {
    discardPicked(file);
    throw error;
  }
}

/** Reads what a zip says it is. Throws an ImportError if it can't be restored here. */
export function inspectBackup(file: File, name: string): PickedBackup {
  const zip = openZip(file);
  try {
    let entries: ZipEntry[];
    try {
      entries = listEntries(zip);
    } catch {
      throw new ImportError('not_zip');
    }
    const about = entries.find((e) => entryKind(e.name) === 'manifest');
    if (!about) throw new ImportError('not_backup');
    let text: string;
    try {
      text = readText(zip, about);
    } catch {
      throw new ImportError('bad_manifest');
    }
    const manifest = readManifest(text, SCHEMA_VERSION);
    const wanted = entries.filter((e) => entryKind(e.name) === 'database' || entryKind(e.name) === 'image');
    if (!wanted.some((e) => entryKind(e.name) === 'database')) throw new ImportError('no_database');
    return { file, name, manifest, entries: wanted, bytes: wanted.reduce((s, e) => s + e.size, 0) };
  } finally {
    zip.close();
  }
}

/** Room for the unpacked backup, with some to spare for the database swap. */
const SPARE_BYTES = 60_000_000;

const stagingRoot = () => new Directory(Paths.cache, 'import-staging');
/** Today's photos while the new ones move in. In documents/, so the system never clears it. */
const asideRoot = () => new Directory(Paths.document, 'before-import');

/** Survives a crash: 'moving' while folders are swapped, 'replaced' once the database is the new one. */
const STATE_KEY = 'my-closet.import-state';
const NOTE_KEY = 'my-closet.import-note';

async function unpack(backup: PickedBackup, staging: Directory, onProgress: (share: number) => void) {
  const zip = openZip(backup.file);
  try {
    let done = 0;
    for (const [i, entry] of backup.entries.entries()) {
      const to = new File(staging, ...entry.name.split('/'));
      if (to.exists) throw new ImportError('damaged', `${entry.name} is in the zip twice`);
      to.create({ intermediates: true });
      const handle = to.open(FileMode.WriteOnly);
      try {
        extractEntry(zip, entry, (bytes) => handle.writeBytesSync(bytes));
      } finally {
        handle.close();
      }
      done += entry.size;
      if (i % 4 === 3) {
        onProgress(done / Math.max(1, backup.bytes));
        await breathe();
      }
    }
  } finally {
    zip.close();
  }
}

/** Checks the staged database against the manifest, brings it up to this app's version and drops foreign image paths. */
async function checkDatabase(staged: SQLiteDatabase, manifest: BackupManifest) {
  // Nothing in a file from elsewhere gets to call SQL functions with side effects.
  staged.execSync('PRAGMA trusted_schema = OFF');
  const health = staged.getFirstSync<{ quick_check: string }>('PRAGMA quick_check(1)');
  if (health?.quick_check !== 'ok') throw new ImportError('damaged');
  // We never create these; in a file from elsewhere they could run on their own.
  const odd = staged.getFirstSync<{ n: number }>(
    "SELECT count(*) AS n FROM sqlite_master WHERE type IN ('trigger', 'view') OR sql LIKE 'CREATE VIRTUAL%'",
  );
  if (odd?.n !== 0) throw new ImportError('damaged');

  const stagedDb = drizzle(staged, { schema });
  const applied = stagedDb.get<{ n: number }>(sql`SELECT count(*) AS n FROM __drizzle_migrations`);
  // The database has the last word on its own version, whatever the manifest says.
  if (!applied || applied.n < 1) throw new ImportError('damaged');
  if (applied.n > SCHEMA_VERSION) throw new ImportError('newer');
  await migrate(stagedDb, migrations);

  const found = countRows(stagedDb);
  if (found.wardrobes < 1 || found.items !== manifest.counts.items || found.outfits !== manifest.counts.outfits)
    throw new ImportError('damaged');

  // Photos are only ever ours: a web address or another file's path is dropped.
  const root = Paths.document.uri;
  rewriteImageUris(stagedDb, (uri) => ownImageUri(uri, root));
}

async function moveFolder(from: Directory, toParent: Directory, name: string) {
  if (from.exists) await from.move(new Directory(toParent, name));
}

/** Puts the photos that stepped aside back where they were. */
async function putFoldersBack() {
  const aside = asideRoot();
  if (!aside.exists) return;
  for (const folder of IMAGE_FOLDERS) {
    const kept = new Directory(aside, folder);
    if (!kept.exists) continue;
    deleteQuietly(new Directory(Paths.document, folder));
    await moveFolder(kept, Paths.document, folder);
  }
  deleteQuietly(aside);
}

/** Replaces everything with the backup, then reloads the app on the new data. */
export async function restoreBackup(backup: PickedBackup, onProgress: (share: number) => void): Promise<void> {
  if (Paths.availableDiskSpace < backup.bytes + SPARE_BYTES) throw new ImportError('no_space');
  const staging = freshDirectory(Paths.cache, stagingRoot().name);
  let staged: SQLiteDatabase | null = null;
  let swapping = false;
  try {
    await unpack(backup, staging, (share) => onProgress(share * 0.9));
    staged = openDatabaseSync(
      DATABASE_ENTRY,
      { useNewConnection: true },
      decodeURIComponent(staging.uri.replace('file://', '')),
    );
    await checkDatabase(staged, backup.manifest);
    onProgress(0.95);

    const aside = freshDirectory(Paths.document, asideRoot().name);
    Storage.setItemSync(STATE_KEY, 'moving');
    swapping = true;
    for (const folder of IMAGE_FOLDERS) {
      const current = new Directory(Paths.document, folder);
      // An empty stand-in marks "there were no photos here", so undoing removes the new ones.
      if (current.exists) await moveFolder(current, aside, folder);
      else new Directory(aside, folder).create();
      await moveFolder(new Directory(staging, folder), Paths.document, folder);
    }
    backupDatabaseSync({ sourceDatabase: staged, destDatabase: sqlite });
    Storage.setItemSync(STATE_KEY, 'replaced');
    swapping = false;
  } catch (error) {
    if (swapping) {
      await putFoldersBack();
      Storage.removeItemSync(STATE_KEY);
    }
    if (error instanceof ImportError) throw error;
    throw new ImportError(error instanceof ZipError ? 'damaged' : 'failed', String(error));
  } finally {
    staged?.closeSync();
    deleteQuietly(staging);
    discardPicked(backup.file);
  }

  // Reminders belonged to the old closet; the new one's are scheduled after the reload.
  await cancelAllLocal();
  Storage.setItemSync(NOTE_KEY, String(backup.manifest.counts.items));
  onProgress(1);
  await reloadAppAsync('Backup imported');
}

/** At launch, before anything reads a photo: finishes or undoes an import the app didn't survive. */
export async function finishInterruptedImport() {
  const state = Storage.getItemSync(STATE_KEY);
  if (!state) return;
  if (state === 'moving') await putFoldersBack();
  else deleteQuietly(asideRoot());
  Storage.removeItemSync(STATE_KEY);
}

/** After the reload: how many pieces just came in, once. */
export function takeImportNote(): number | null {
  const note = Storage.getItemSync(NOTE_KEY);
  if (note === null) return null;
  Storage.removeItemSync(NOTE_KEY);
  return Number(note) || 0;
}
