/**
 * Zips too big for memory. Writing streams through fflate; photos are stored
 * as they are (WebP and JPEG don't shrink) and the rest is deflated.
 *
 * Reading goes through the zip's central directory, not front to back.
 * fflate's streaming reader has to guess where a streamed entry ends by
 * looking for a signature, and cuts a photo short if its bytes happen to
 * contain one. The directory has the real sizes and checksums. Pure: files
 * come in as a `ZipSource`, so tests run on plain arrays.
 */
import { Inflate, Zip, ZipDeflate, ZipPassThrough } from 'fflate';

export const CHUNK = 256 * 1024;
/** Deflate can grow data about a thousandfold, so it's unpacked in small bites: at most ~8 MB in memory at once. */
const INFLATE_CHUNK = 8 * 1024;

// -------------------------------------------------------------- writing --

export type ZipWriter = {
  /** Adds one file from its chunks. `store` skips compression. */
  add: (name: string, chunks: Iterable<Uint8Array>, options?: { store?: boolean }) => void;
  end: () => void;
};

/** Zip32 limits, which fflate doesn't check. */
export const MAX_ENTRIES = 65_000;
export const MAX_BYTES = 4_000_000_000;

export function createZipWriter(write: (bytes: Uint8Array) => void): ZipWriter {
  let failure: Error | null = null;
  let entries = 0;
  let written = 0;
  const zip = new Zip((error, data) => {
    if (error) failure = error;
    else {
      written += data.length;
      write(data);
    }
  });
  const check = () => {
    if (failure) throw failure;
    if (entries > MAX_ENTRIES || written > MAX_BYTES) throw new Error('Too much for one zip');
  };
  return {
    add(name, chunks, { store = false } = {}) {
      entries++;
      const file = store ? new ZipPassThrough(name) : new ZipDeflate(name, { level: 6 });
      zip.add(file);
      for (const chunk of chunks) {
        file.push(chunk, false);
        check();
      }
      file.push(new Uint8Array(0), true);
      check();
    },
    end() {
      zip.end();
      check();
    },
  };
}

// -------------------------------------------------------------- reading --

/** Random access to the zip's bytes. */
export type ZipSource = { size: number; read: (offset: number, length: number) => Uint8Array };

export type ZipEntry = {
  name: string;
  /** 0 stored, 8 deflated. */
  method: number;
  crc: number;
  compressedSize: number;
  size: number;
  headerOffset: number;
  encrypted: boolean;
};

export class ZipError extends Error {}

const u16 = (b: Uint8Array, o: number) => b[o]! | (b[o + 1]! << 8);
const u32 = (b: Uint8Array, o: number) => (u16(b, o) | (u16(b, o + 2) << 16)) >>> 0;

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const EOCD_SIZE = 22;

function readExactly(source: ZipSource, offset: number, length: number): Uint8Array {
  if (offset < 0 || length < 0 || offset + length > source.size) throw new ZipError('Truncated');
  const bytes = source.read(offset, length);
  if (bytes.length !== length) throw new ZipError('Truncated');
  return bytes;
}

function utf8(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  try {
    return decodeURIComponent(
      binary.replace(/[%\x80-\xff]/g, (c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`),
    );
  } catch {
    return binary;
  }
}

/** The files in the zip, from the directory at its end. */
export function listEntries(source: ZipSource): ZipEntry[] {
  const tailSize = Math.min(source.size, EOCD_SIZE + 0xffff);
  const tail = readExactly(source, source.size - tailSize, tailSize);
  let at = tail.length - EOCD_SIZE;
  while (at >= 0 && u32(tail, at) !== EOCD) at--;
  if (at < 0) throw new ZipError('Not a zip');
  const count = u16(tail, at + 10);
  const length = u32(tail, at + 12);
  const offset = u32(tail, at + 16);
  const dir = readExactly(source, offset, length);
  const entries: ZipEntry[] = [];
  let p = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > dir.length || u32(dir, p) !== CENTRAL) throw new ZipError('Bad directory');
    const nameLength = u16(dir, p + 28);
    const next = p + 46 + nameLength + u16(dir, p + 30) + u16(dir, p + 32);
    if (next > dir.length) throw new ZipError('Bad directory');
    entries.push({
      name: utf8(dir.subarray(p + 46, p + 46 + nameLength)),
      encrypted: (u16(dir, p + 8) & 1) === 1,
      method: u16(dir, p + 10),
      crc: u32(dir, p + 16),
      compressedSize: u32(dir, p + 20),
      size: u32(dir, p + 24),
      headerOffset: u32(dir, p + 42),
    });
    p = next;
  }
  return entries;
}

let table: Uint32Array | null = null;
function crcTable(): Uint32Array {
  if (table) return table;
  table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
}

function crc32(crc: number, bytes: Uint8Array): number {
  const t = crcTable();
  let c = ~crc;
  for (let i = 0; i < bytes.length; i++) c = t[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  return ~c >>> 0;
}

/** Unpacks one entry piece by piece, checking its size and checksum. */
export function extractEntry(source: ZipSource, entry: ZipEntry, write: (bytes: Uint8Array) => void): void {
  if (entry.encrypted || (entry.method !== 0 && entry.method !== 8)) throw new ZipError(`Can't read ${entry.name}`);
  const header = readExactly(source, entry.headerOffset, 30);
  if (u32(header, 0) !== LOCAL) throw new ZipError('Bad entry');
  const start = entry.headerOffset + 30 + u16(header, 26) + u16(header, 28);

  let crc = 0;
  let size = 0;
  const emit = (bytes: Uint8Array) => {
    size += bytes.length;
    // Never unpack more than the directory promised (a zip bomb, or damage).
    if (size > entry.size) throw new ZipError(`${entry.name} is damaged`);
    crc = crc32(crc, bytes);
    if (bytes.length > 0) write(bytes);
  };
  const inflate = entry.method === 8 ? new Inflate(emit) : null;
  const step = inflate ? INFLATE_CHUNK : CHUNK;
  for (let done = 0; done < entry.compressedSize;) {
    const length = Math.min(step, entry.compressedSize - done);
    const bytes = readExactly(source, start + done, length);
    done += length;
    if (inflate) inflate.push(bytes, done === entry.compressedSize);
    else emit(bytes);
  }
  if (size !== entry.size || crc !== entry.crc) throw new ZipError(`${entry.name} is damaged`);
}

/** A small text entry (the manifest). */
export function readText(source: ZipSource, entry: ZipEntry, limit = 64 * 1024): string {
  if (entry.size > limit) throw new ZipError(`${entry.name} is too big`);
  const parts: number[] = [];
  extractEntry(source, entry, (bytes) => {
    for (const b of bytes) parts.push(b);
  });
  return utf8(Uint8Array.from(parts));
}
