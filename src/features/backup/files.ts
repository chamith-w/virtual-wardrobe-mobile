/** File-handle plumbing for backups. */
import { Directory, File, FileMode, Paths } from 'expo-file-system';

import { IMAGE_FOLDERS } from './manifest';
import { CHUNK, type ZipSource } from './zip';

/** Lets the screen draw between files. */
export const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export function* chunksOf(file: File): Generator<Uint8Array> {
  const handle = file.open(FileMode.ReadOnly);
  try {
    let left = handle.size ?? 0;
    while (left > 0) {
      const bytes = handle.readBytes(Math.min(CHUNK, left));
      if (bytes.length === 0) return;
      left -= bytes.length;
      yield bytes;
    }
  } finally {
    handle.close();
  }
}

export function openZip(file: File): ZipSource & { close: () => void } {
  const handle = file.open(FileMode.ReadOnly);
  return {
    size: handle.size ?? 0,
    read: (offset, length) => {
      handle.offset = offset;
      return handle.readBytes(length);
    },
    close: () => handle.close(),
  };
}

/** Every stored image with its path relative to documents/ ("items/<id>/thumb.webp"). */
export function storedImages(): { path: string; file: File }[] {
  const out: { path: string; file: File }[] = [];
  const walk = (dir: Directory, prefix: string) => {
    for (const entry of dir.list()) {
      const path = `${prefix}/${entry.name}`;
      if (entry instanceof Directory) walk(entry, path);
      else out.push({ path, file: entry });
    }
  };
  for (const folder of IMAGE_FOLDERS) {
    const dir = new Directory(Paths.document, folder);
    if (dir.exists) walk(dir, folder);
  }
  return out;
}

export function freshDirectory(parent: Directory, name: string): Directory {
  const dir = new Directory(parent, name);
  if (dir.exists) dir.delete();
  dir.create({ intermediates: true });
  return dir;
}

export function deleteQuietly(entry: File | Directory) {
  try {
    if (entry.exists) entry.delete();
  } catch {
    // Left in the cache; the system clears it.
  }
}
