import { firstViewId } from './view-ids';

const NOW = Date.UTC(2026, 11, 27, 6, 0, 0);

describe('firstViewId', () => {
  it('leaves room for a session’s canvases before the next reload’s ids', () => {
    expect(firstViewId(NOW + 5_000) - firstViewId(NOW)).toBe(5_000);
  });

  it('is always a positive 32-bit integer', () => {
    for (const now of [0, NOW, 999_999_999, 1_999_999_999_999]) {
      const id = firstViewId(now);
      expect(Number.isInteger(id)).toBe(true);
      expect(id).toBeGreaterThanOrEqual(1000);
      expect(id).toBeLessThan(2 ** 31 - 1_000_000);
    }
  });
});
