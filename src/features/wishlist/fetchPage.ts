import { File, Paths } from 'expo-file-system';

import { newId } from '@/lib/ids';

import { parsePage, type PageDetails } from './link';

const TIMEOUT_MS = 12_000;
/** Share tags sit in the head; a page longer than this has them well before the end. */
const MAX_HTML = 1_500_000;

/** Reads a shop page's title, picture and price. Only runs when the user asks for it. */
export async function fetchPageDetails(url: string): Promise<PageDetails> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'text/html,application/xhtml+xml' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const html = await res.text();
    return parsePage(html.slice(0, MAX_HTML), res.url || url);
  } finally {
    clearTimeout(timer);
  }
}

/** Downloads a product picture to the cache, ready for the cutout. */
export async function downloadPicture(imageUrl: string): Promise<string> {
  const file = await File.downloadFileAsync(imageUrl, new File(Paths.cache, `wish-${newId()}`));
  return file.uri;
}
