import type { ZoneType } from '@/features/items/catalog';

import { defaultZoneName, nextSortOrder, planZoneDeletion, zonesLine, zoneNameProblem } from './zones';

const zone = (id: string, type: ZoneType, name: string, sortOrder: number, wardrobeId = 'home') => ({
  id,
  type,
  name,
  sortOrder,
  wardrobeId,
});
const RAIL = zone('rail', 'rail', 'Hanging rail', 0);
const KNITS = zone('knits', 'shelf', 'Knitwear', 1);
const DENIM = zone('denim', 'shelf', 'Denim', 2);
const HOME = [RAIL, KNITS, DENIM];

describe('zone names', () => {
  it('needs a name that is free in this wardrobe', () => {
    expect(zoneNameProblem('  ', null, HOME)).toMatch(/name/);
    expect(zoneNameProblem('denim', null, HOME)).toBe('There’s already a Denim');
    expect(zoneNameProblem('denim', 'denim', HOME)).toBeNull();
  });

  it('numbers new zones', () => {
    expect(defaultZoneName('drawer', HOME)).toBe('Drawer');
    expect(defaultZoneName('drawer', [{ name: 'drawer' }, { name: 'Drawer 2' }])).toBe('Drawer 3');
    expect(nextSortOrder(HOME)).toBe(3);
    expect(nextSortOrder([])).toBe(0);
  });
});

describe('deleting a zone', () => {
  const piece = (id: string, category: 'knitwear' | 'shirts') => ({ id, category, wardrobeId: 'home' });

  it('moves pieces to the same kind of zone, else their category’s', () => {
    expect(planZoneDeletion(KNITS, HOME, [piece('a', 'knitwear'), piece('b', 'shirts')])).toEqual([
      { zoneId: 'denim', itemIds: ['a', 'b'] },
    ]);
    expect(planZoneDeletion(RAIL, HOME, [piece('c', 'shirts')])).toEqual([{ zoneId: 'knits', itemIds: ['c'] }]);
  });

  it('keeps the last zone, and never borrows one from another wardrobe', () => {
    const elsewhere = zone('x', 'rail', 'Rail', 0, 'storage');
    expect(planZoneDeletion(RAIL, [RAIL, elsewhere], [piece('a', 'shirts')])).toBeNull();
    expect(planZoneDeletion(KNITS, HOME, [])).toEqual([]);
  });
});

describe('zonesLine', () => {
  it('counts each kind in the order it first appears', () => {
    const of = (...types: ('rail' | 'shelf' | 'drawer' | 'shoes' | 'accessories')[]) => types.map((type) => ({ type }));
    expect(zonesLine(of('rail', 'shelf', 'shelf', 'drawer', 'shoes', 'accessories'))).toBe(
      'Rail, 2 shelves, drawer, shoe rack, tray',
    );
    expect(zonesLine(of('drawer', 'drawer'))).toBe('2 drawers');
    expect(zonesLine([])).toBe('');
  });
});
