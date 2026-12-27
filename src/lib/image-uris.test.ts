import { isStoredImageUri, ownImageUri, rebaseImageUri } from './image-uris';

const container = (id: string) => `file:///var/mobile/Containers/Data/Application/${id}/Documents/`;
const OLD = container('7EB66368-DA2D-493E-9672-D978D883E8EF');
const NOW = container('ED5356EF-1549-44E4-BA63-F2939DF09B7B');

describe('rebaseImageUri', () => {
  it.each(['items/a1/thumb.webp', 'wishlist/wish-silk-scarf.webp', 'outfits/o1-mvjlyv9r.png', 'logs/p1.jpg'])(
    'moves %s to the current container',
    (path) => {
      expect(rebaseImageUri(OLD + path, NOW)).toBe(NOW + path);
    },
  );

  it('leaves a current URI alone', () => {
    const uri = `${NOW}items/a1/cutout.webp`;
    expect(rebaseImageUri(uri, NOW)).toBe(uri);
  });

  it('accepts a documents URI without a trailing slash', () => {
    expect(rebaseImageUri(`${OLD}items/a1/thumb.webp`, NOW.slice(0, -1))).toBe(`${NOW}items/a1/thumb.webp`);
  });

  it('handles Android’s files directory', () => {
    const now = 'file:///data/user/10/com.example.closet/files/';
    expect(rebaseImageUri('file:///data/user/0/com.example.closet/files/logs/p1.jpg', now)).toBe(`${now}logs/p1.jpg`);
  });

  it('ignores empty values and images that aren’t ours', () => {
    expect(rebaseImageUri(null, NOW)).toBeNull();
    expect(rebaseImageUri('https://example.com/items/a.png', NOW)).toBe('https://example.com/items/a.png');
    const cached = OLD.replace('Documents', 'Library/Caches') + 'items/a.png';
    expect(rebaseImageUri(cached, NOW)).toBe(cached);
  });
});

describe('image paths from an imported backup', () => {
  it.each(['items/a1/thumb.webp', 'wishlist/wish-silk-scarf.webp', 'outfits/o1-mvjlyv9r.png', 'logs/p1.jpg'])(
    'keeps %s, moved to this phone',
    (path) => {
      expect(ownImageUri(OLD + path, NOW)).toBe(NOW + path);
      expect(isStoredImageUri(NOW + path, NOW)).toBe(true);
    },
  );

  it.each([
    'https://evil.example/items/pixel.png',
    'https://evil.example/Documents/items/pixel.png',
    `${NOW}SQLite/my-closet.db`,
    `${NOW}items/../SQLite/my-closet.db`,
    `${OLD}items/../SQLite/my-closet.db`,
    `${NOW}items/a1/%2e%2e/x.png`,
    `${NOW}items`,
    NOW,
    'file:///etc/hosts',
    'data:image/png;base64,AA',
    '',
  ])('drops %s', (uri) => {
    expect(ownImageUri(uri, NOW)).toBeNull();
    expect(isStoredImageUri(uri, NOW)).toBe(false);
  });

  it('leaves an empty column empty', () => expect(ownImageUri(null, NOW)).toBeNull());
});
