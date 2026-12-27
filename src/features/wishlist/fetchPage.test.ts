import { fetch } from 'expo/fetch';

import { downloadPicture, fetchPageDetails } from './fetchPage';

const written: Uint8Array[] = [];

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'file:///cache/' },
  File: class {
    uri: string;
    constructor(dir: string, name: string) {
      this.uri = dir + name;
    }
    async write(bytes: Uint8Array) {
      written.push(bytes);
    }
  },
}));

const mockFetch = jest.mocked(fetch);
let sent = 0;

/** Answers with `chunks`, counting what's actually read. */
function answer(chunks: Uint8Array[], init: { type?: string; url?: string; length?: number; status?: number } = {}) {
  const { type = 'text/html', url = '', length, status = 200 } = init;
  sent = 0;
  const left = [...chunks];
  const headers = new Map<string, string>([['content-type', type]]);
  if (length !== undefined) headers.set('content-length', String(length));
  const read = async () => {
    const value = left.shift();
    if (value) sent += value.length;
    return { done: !value, value };
  };
  mockFetch.mockResolvedValueOnce({
    ok: status < 400,
    status,
    url,
    headers: { get: (name: string) => headers.get(name) ?? null },
    body: { getReader: () => ({ read }) },
  } as unknown as Awaited<ReturnType<typeof fetch>>);
}
const signalOf = () => mockFetch.mock.calls.at(-1)![1]!.signal!;
const bytes = (text: string) => new TextEncoder().encode(text);
const MB = 1_000_000;

beforeEach(() => {
  mockFetch.mockReset();
  written.length = 0;
});

describe('reading a shop page', () => {
  it('resolves pictures against the address it was redirected to', async () => {
    answer([bytes('<meta property="og:title" content="Co'), bytes('at"><meta property="og:image" content="/a.jpg">')], {
      url: 'https://www.shop.com/coat',
    });
    await expect(fetchPageDetails('http://shop.com/coat')).resolves.toMatchObject({
      title: 'Coat',
      imageUrl: 'https://www.shop.com/a.jpg',
    });
    expect(mockFetch.mock.calls[0]![0]).toBe('https://shop.com/coat');
    expect(signalOf().aborted).toBe(false);
  });

  it('stops downloading an endless page and keeps the start', async () => {
    const filler = new Uint8Array(MB).fill(32);
    answer([bytes('<title>Coat</title>'), ...Array.from({ length: 50 }, () => filler)]);
    await expect(fetchPageDetails('https://shop.com/coat')).resolves.toMatchObject({ title: 'Coat' });
    expect(sent).toBeLessThan(3 * MB);
    expect(signalOf().aborted).toBe(true);
  });

  it('never asks a private address, and drops a redirect to one', async () => {
    await expect(fetchPageDetails('http://192.168.1.1/')).rejects.toThrow('public');
    expect(mockFetch).not.toHaveBeenCalled();
    answer([bytes('<title>Router</title>')], { url: 'http://192.168.1.1/' });
    await expect(fetchPageDetails('https://shop.com/coat')).rejects.toThrow('private');
    expect(sent).toBe(0);
  });

  it('refuses what is not a page', async () => {
    answer([new Uint8Array(10)], { type: 'video/mp4' });
    await expect(fetchPageDetails('https://shop.com/coat')).rejects.toThrow('kind');
    answer([], { status: 404 });
    await expect(fetchPageDetails('https://shop.com/coat')).rejects.toThrow('404');
  });
});

describe('downloading a picture', () => {
  it('saves it to the cache', async () => {
    answer([Uint8Array.of(1, 2), Uint8Array.of(3)], { type: 'image/jpeg' });
    await expect(downloadPicture('https://shop.com/a.jpg')).resolves.toMatch(/^file:\/\/\/cache\/wish-/);
    expect(written).toEqual([Uint8Array.of(1, 2, 3)]);
  });

  it('refuses one that is too big, whether or not the server says so', async () => {
    const chunk = new Uint8Array(4 * MB);
    answer([chunk], { type: 'image/png', length: 90 * MB });
    await expect(downloadPicture('https://shop.com/a.png')).rejects.toThrow('Too big');
    expect(sent).toBe(0);
    answer(
      Array.from({ length: 50 }, () => chunk),
      { type: 'image/png' },
    );
    await expect(downloadPicture('https://shop.com/a.png')).rejects.toThrow('Too big');
    expect(sent).toBeLessThan(20 * MB);
    expect(written).toEqual([]);
  });

  it('refuses a page dressed up as a picture', async () => {
    answer([bytes('<html>')], { type: 'text/html' });
    await expect(downloadPicture('https://shop.com/a.png')).rejects.toThrow('kind');
  });
});
