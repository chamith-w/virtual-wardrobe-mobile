import { strToU8, unzipSync, zipSync } from 'fflate';

import {
  backupFileName,
  buildManifest,
  countsLine,
  sizeLabel,
  entryKind,
  ImportError,
  isBackupFileName,
  readManifest,
  type BackupCounts,
  type ImportProblem,
} from './manifest';
import { createZipWriter, extractEntry, listEntries, readText, ZipError, type ZipSource } from './zip';

const NOW = new Date(2026, 9, 5, 9);
const counts: BackupCounts = { wardrobes: 2, items: 36, outfits: 6, wearLogs: 214, trips: 1, wishlist: 3, images: 75 };
const manifest = buildManifest({ appVersion: '1.0.0', schemaVersion: 5, now: NOW, counts });
const sourceOf = (bytes: Uint8Array): ZipSource => ({
  size: bytes.length,
  read: (offset, length) => bytes.slice(offset, offset + length),
});

function join(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
function* chunked(bytes: Uint8Array, size: number) {
  for (let i = 0; i < bytes.length; i += size) yield bytes.slice(i, i + size);
}
/** Noise with the zip "data descriptor" signature planted in it, as a real photo could have by chance. */
const photo = Uint8Array.from({ length: 50_000 }, (_, i) => (i * 7919 + (i >> 3)) & 0xff);
photo.set([0x50, 0x4b, 0x07, 0x08], 1234);
const database = strToU8('SQLite format 3\0'.repeat(5000));

function makeBackup(json: string = JSON.stringify(manifest)): Uint8Array {
  const parts: Uint8Array[] = [];
  const zip = createZipWriter((b) => parts.push(b.slice()));
  zip.add('manifest.json', [strToU8(json)]);
  zip.add('my-closet.db', chunked(database, 7000));
  zip.add('items/abc/cutout.webp', chunked(photo, 9000), { store: true });
  zip.end();
  return join(parts);
}

const problemOf = (run: () => unknown): ImportProblem | null => {
  try {
    run();
    return null;
  } catch (e) {
    return e instanceof ImportError ? e.problem : 'failed';
  }
};

describe('manifest', () => {
  it('round-trips', () => {
    expect(readManifest(JSON.stringify(manifest), 5)).toEqual(manifest);
    expect(manifest).toMatchObject({ app: 'my-closet', format: 1, appVersion: '1.0.0', schemaVersion: 5, counts });
    expect(backupFileName(NOW)).toBe('my-closet-2026-10-05.zip');
    expect(isBackupFileName(backupFileName(NOW))).toBe(true);
    expect(isBackupFileName('my-closet.db')).toBe(false);
    expect(countsLine({ ...counts, outfits: 1 })).toBe('36 pieces, 1 outfit and 214 days logged');
    expect([200, 840_000, 12_400_000, 1_400_000_000].map(sizeLabel)).toEqual(['1 KB', '840 KB', '12 MB', '1.4 GB']);
  });

  it('accepts an older database and refuses a newer one', () => {
    expect(problemOf(() => readManifest(JSON.stringify({ ...manifest, schemaVersion: 3 }), 5))).toBeNull();
    expect(problemOf(() => readManifest(JSON.stringify({ ...manifest, schemaVersion: 6 }), 5))).toBe('newer');
    expect(problemOf(() => readManifest(JSON.stringify({ ...manifest, format: 2 }), 5))).toBe('newer');
  });

  it.each([
    ['another app', { ...manifest, app: 'other' }, 'not_backup'],
    ['no schema version', { ...manifest, schemaVersion: undefined }, 'bad_manifest'],
    ['a zero version', { ...manifest, schemaVersion: 0 }, 'bad_manifest'],
    ['no counts', { ...manifest, counts: null }, 'bad_manifest'],
    ['negative counts', { ...manifest, counts: { ...counts, items: -1 } }, 'bad_manifest'],
    ['no date', { ...manifest, createdAt: 'yesterday' }, 'bad_manifest'],
    ['a list', [], 'not_backup'],
    ['null', null, 'bad_manifest'],
  ])('refuses %s', (_, value, problem) => {
    expect(problemOf(() => readManifest(JSON.stringify(value), 5))).toBe(problem);
  });

  it('refuses what is not JSON', () => {
    expect(problemOf(() => readManifest('{', 5))).toBe('bad_manifest');
  });
});

describe('which files belong', () => {
  it.each([
    ['manifest.json', 'manifest'],
    ['my-closet.db', 'database'],
    ['items/3f2a-11/cutout.webp', 'image'],
    ['outfits/3f2a-1700.png', 'image'],
    ['wishlist/wish-silk-scarf.webp', 'image'],
    ['logs/a.jpg', 'image'],
    ['items/', 'ignored'],
    ['items/../my-closet.db', 'ignored'],
    ['items/a/../../x', 'ignored'],
    ['../items/a.webp', 'ignored'],
    ['/items/a.webp', 'ignored'],
    ['items\\a.webp', 'ignored'],
    ['items/a b.webp', 'ignored'],
    ['items/a/b/c.webp', 'ignored'],
    ['__MACOSX/items/._a.webp', 'ignored'],
    ['items/.DS_Store', 'ignored'],
    ['SQLite/x.db', 'ignored'],
  ])('%s is %s', (path, kind) => expect(entryKind(path)).toBe(kind));
});

describe('zip', () => {
  const zip = makeBackup();

  it('can be opened by any unzip tool', () => {
    const files = unzipSync(zip);
    expect(Object.keys(files)).toEqual(['manifest.json', 'my-closet.db', 'items/abc/cutout.webp']);
    expect(files['items/abc/cutout.webp']).toEqual(photo);
  });

  it('reads back exactly, even a photo containing a zip signature', () => {
    const source = sourceOf(zip);
    const entries = listEntries(source);
    expect(entries.map((e) => [e.name, e.method, e.size])).toEqual([
      ['manifest.json', 8, JSON.stringify(manifest).length],
      ['my-closet.db', 8, database.length],
      ['items/abc/cutout.webp', 0, photo.length],
    ]);
    const unpack = (name: string) => {
      const parts: Uint8Array[] = [];
      extractEntry(
        source,
        entries.find((e) => e.name === name)!,
        (b) => parts.push(b.slice()),
      );
      return join(parts);
    };
    expect(unpack('items/abc/cutout.webp')).toEqual(photo);
    expect(unpack('my-closet.db')).toEqual(database);
    expect(readManifest(readText(source, entries[0]!), 5)).toEqual(manifest);
  });

  it('reads zips made by other tools', () => {
    const other = zipSync({ 'manifest.json': strToU8('{"é":1}'), items: { 'a.webp': photo } });
    const source = sourceOf(other);
    const entries = listEntries(source);
    expect(
      readText(
        source,
        entries.find((e) => e.name === 'manifest.json')!,
      ),
    ).toBe('{"é":1}');
    expect(entries.map((e) => e.name)).toContain('items/a.webp');
  });

  it('rejects a backup from a newer version of the app', () => {
    const newer = sourceOf(makeBackup(JSON.stringify({ ...manifest, schemaVersion: 99 })));
    const entry = listEntries(newer).find((e) => e.name === 'manifest.json')!;
    expect(problemOf(() => readManifest(readText(newer, entry), 5))).toBe('newer');
  });

  it('notices damage, truncation and files that are not zips', () => {
    expect(() => listEntries(sourceOf(strToU8('hello, not a zip at all')))).toThrow(ZipError);
    expect(() => listEntries(sourceOf(new Uint8Array(0)))).toThrow(ZipError);
    expect(() => listEntries(sourceOf(zip.slice(0, zip.length - 40)))).toThrow(ZipError);
    const bent = zip.slice();
    const at = zip.length - 20_000; // inside the stored photo
    bent[at] = bent[at]! ^ 0xff;
    const source = sourceOf(bent);
    const entry = listEntries(source).find((e) => e.name.endsWith('cutout.webp'))!;
    expect(() => extractEntry(source, entry, () => {})).toThrow(/damaged/);
  });

  it('unpacks highly compressed data a little at a time', () => {
    const size = 40_000_000;
    const source = sourceOf(zipSync({ 'my-closet.db': new Uint8Array(size) }));
    let largest = 0;
    let total = 0;
    extractEntry(source, listEntries(source)[0]!, (b) => {
      largest = Math.max(largest, b.length);
      total += b.length;
    });
    expect(total).toBe(size);
    expect(largest).toBeLessThan(10_000_000);
  });

  it('never unpacks more than the directory promised', () => {
    const source = sourceOf(zip);
    const entry = listEntries(source).find((e) => e.name === 'my-closet.db')!;
    let bytes = 0;
    expect(() => extractEntry(source, { ...entry, size: 100 }, (b) => (bytes += b.length))).toThrow(/damaged/);
    expect(bytes).toBeLessThanOrEqual(100);
  });
});
