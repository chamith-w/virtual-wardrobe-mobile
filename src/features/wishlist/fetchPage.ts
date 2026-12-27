import { fetch } from 'expo/fetch';
import { File, Paths } from 'expo-file-system';

import { newId } from '@/lib/ids';

import { parsePage, safeRemoteUrl, type PageDetails } from './link';

const TIMEOUT_MS = 12_000;
/** Share tags sit in the head; a page longer than this has them well before the end. */
const MAX_HTML = 1_500_000;
const MAX_PICTURE = 15_000_000;

type Limits = {
  accept: string;
  /** Checked against the Content-Type the server sends. */
  type: RegExp;
  maxBytes: number;
  /** What to do with more than `maxBytes`: keep the start, or give up. */
  tooBig: 'cut' | 'refuse';
};

/** Loads an address nobody has vouched for: public https only, one deadline, and never more than `maxBytes`. */
async function load(address: string, { accept, type, maxBytes, tooBig }: Limits) {
  const url = safeRemoteUrl(address);
  if (!url) throw new Error('Not a public web address');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let finished = false;
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { Accept: accept } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    // A redirect can lead anywhere, so where it ended up counts too.
    const finalUrl = safeRemoteUrl(res.url || url);
    if (!finalUrl) throw new Error('Redirected to a private address');
    if (!type.test(res.headers.get('content-type') ?? '')) throw new Error('Unexpected kind of file');
    if (tooBig === 'refuse' && Number(res.headers.get('content-length')) > maxBytes) throw new Error('Too big');

    const chunks: Uint8Array[] = [];
    let size = 0;
    const reader = res.body?.getReader();
    while (reader && size < maxBytes) {
      const { done, value } = await reader.read();
      if (done) {
        finished = true;
        break;
      }
      const room = maxBytes - size;
      if (value.length > room && tooBig === 'refuse') throw new Error('Too big');
      chunks.push(value.length > room ? value.subarray(0, room) : value);
      size += Math.min(value.length, room);
    }
    const bytes = new Uint8Array(size);
    let at = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, at);
      at += chunk.length;
    }
    return { bytes, url: finalUrl };
  } finally {
    clearTimeout(timer);
    // Stops the rest of a download we've given up on.
    if (!finished) controller.abort();
  }
}

/** Reads a shop page's title, picture and price. Only runs when the user asks for it. */
export async function fetchPageDetails(address: string): Promise<PageDetails> {
  const { bytes, url } = await load(address, {
    accept: 'text/html,application/xhtml+xml',
    type: /^$|html|xml/i,
    maxBytes: MAX_HTML,
    tooBig: 'cut',
  });
  return parsePage(new TextDecoder().decode(bytes), url);
}

/** Downloads a product picture to the cache, ready for the cutout. */
export async function downloadPicture(address: string): Promise<string> {
  const { bytes } = await load(address, {
    accept: 'image/*',
    // Some shops' storage labels every file "octet-stream"; the cutout step refuses what isn't a picture.
    type: /^image\/|octet-stream/i,
    maxBytes: MAX_PICTURE,
    tooBig: 'refuse',
  });
  const file = new File(Paths.cache, `wish-${newId()}`);
  await file.write(bytes);
  return file.uri;
}
