import type { ItemStatus, Season } from '@/features/items/catalog';

import { bringBack, halfOn, isOffSeason, packAway } from './rotation';

const piece = (id: string, seasons: Season[], status: ItemStatus = 'in_wardrobe') => ({ id, seasons, status });
const ids = (list: { id: string }[]) => list.map((i) => i.id);

describe('which half of the year', () => {
  it('splits spring/summer from autumn/winter, flipped in the south', () => {
    expect(halfOn(new Date(2026, 6, 1), 51)).toBe('warm');
    expect(halfOn(new Date(2026, 2, 1), 51)).toBe('warm');
    expect(halfOn(new Date(2026, 11, 27), 51)).toBe('cool');
    expect(halfOn(new Date(2026, 11, 27), -33)).toBe('warm');
    expect(halfOn(new Date(2026, 8, 1), null)).toBe('cool');
  });
});

describe('packing away', () => {
  it('takes only pieces tagged wholly for the other half', () => {
    expect(isOffSeason(piece('a', ['summer']), 'cool')).toBe(true);
    expect(isOffSeason(piece('a', ['spring', 'summer']), 'cool')).toBe(true);
    expect(isOffSeason(piece('a', ['summer', 'autumn']), 'cool')).toBe(false);
    expect(isOffSeason(piece('a', []), 'cool')).toBe(false);
  });

  it('leaves pieces that are out where they are, and says so', () => {
    const plan = packAway(
      [
        piece('tee', ['summer']),
        piece('lent', ['summer'], 'lent'),
        piece('stored', ['summer'], 'storage'),
        piece('gone', ['summer'], 'archived'),
        piece('coat', ['winter']),
        piece('jeans', []),
      ],
      'cool',
    );
    expect(ids(plan.move)).toEqual(['tee']);
    expect(ids(plan.out)).toEqual(['lent']);
  });
});

describe('bringing back', () => {
  it('preselects stored pieces for the season it is', () => {
    const plan = bringBack(
      [
        piece('coat', ['winter'], 'storage'),
        piece('knit', ['spring', 'autumn'], 'storage'),
        piece('sandals', ['summer'], 'storage'),
        piece('case', [], 'storage'),
        piece('scarf', ['winter']),
      ],
      'cool',
    );
    expect(ids(plan.inSeason)).toEqual(['coat', 'knit']);
    expect(ids(plan.rest)).toEqual(['sandals', 'case']);
  });

  it('mirrors packing away: what went in for winter comes out for summer', () => {
    const items = [piece('a', ['summer']), piece('b', ['spring', 'summer'])];
    const stored = packAway(items, 'cool').move.map((i) => ({ ...i, status: 'storage' as const }));
    expect(ids(bringBack(stored, 'warm').inSeason)).toEqual(['a', 'b']);
  });
});
