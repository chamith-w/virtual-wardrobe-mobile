import { SEED_GARMENTS, buildDemoPlan } from '@/db/seed/demo-plan';
import type { Category } from '@/features/items/catalog';
import { addDays, toDayKey } from '@/lib/dates';

import {
  bestCostPerWear,
  categoryBreakdown,
  defaultMonth,
  leastWorn,
  mainCurrency,
  mostWorn,
  paletteSentence,
  paletteShares,
  rotationFor,
  segmentAt,
  shortestTurn,
  spendingByMonth,
  wornShare,
  wornTrend,
  type InsightItem,
} from './compute';

const NOW = new Date(2026, 9, 15, 12);

let n = 0;
function piece(over: Partial<InsightItem> = {}): InsightItem {
  n++;
  return {
    id: `p${n}`,
    name: `Piece ${n}`,
    category: 'tshirts',
    colors: [{ name: 'White', hex: '#F5F3EE' }],
    status: 'in_wardrobe',
    statusChangedAt: null,
    price: null,
    currency: 'USD',
    purchaseDate: null,
    createdAt: addDays(NOW, -200),
    wearCount: 0,
    lastWornAt: null,
    ...over,
  };
}
const inColor = (name: string, hex: string, count: number) =>
  Array.from({ length: count }, () => piece({ colors: [{ name, hex }] }));

describe('palette', () => {
  it('counts the main colour of each live piece, most common first', () => {
    const items = [
      ...inColor('Navy', '#26354E', 3),
      ...inColor('Rust', '#B5542E', 1),
      piece({ status: 'archived', colors: [{ name: 'Rust', hex: '#B5542E' }] }),
      piece({ colors: [] }),
    ];
    expect(paletteShares(items)).toEqual([
      { name: 'Navy', hex: '#26354E', count: 3, share: 0.75, folded: 0 },
      { name: 'Rust', hex: '#B5542E', count: 1, share: 0.25, folded: 0 },
    ]);
  });

  it('folds the tail into Other, but never a single colour', () => {
    const many = (k: number) => Array.from({ length: k }, (_, i) => inColor(`C${i}`, '#123456', k - i)).flat();
    const nine = paletteShares(many(9), 7);
    expect(nine).toHaveLength(8);
    expect(nine[7]).toMatchObject({ name: 'Other', hex: null, folded: 2, count: 3 });
    expect(nine.reduce((s, x) => s + x.share, 0)).toBeCloseTo(1);
    const eight = paletteShares(many(8), 7);
    expect(eight).toHaveLength(8);
    expect(eight.some((s) => s.name === 'Other')).toBe(false);
  });

  it('sums up neutrals and accents', () => {
    expect(paletteSentence([])).toBeNull();
    expect(paletteSentence(inColor('Black', '#1D1C1B', 2))).toMatch(/All neutrals/);
    expect(paletteSentence(inColor('Rust', '#B5542E', 2))).toBe('No neutrals at all. Rust set the tone.');
    const mixed = [
      ...inColor('Black', '#1D1C1B', 2),
      ...inColor('Rust', '#B5542E', 1),
      ...inColor('Sage', '#A3B196', 1),
    ];
    expect(paletteSentence(mixed)).toBe('50% neutrals. Rust and sage do the talking.');
  });

  it('finds the tapped segment clockwise from the top', () => {
    const shares = [{ share: 0.5 }, { share: 0.25 }, { share: 0.25 }];
    const ring = { inner: 50, outer: 75 };
    expect(segmentAt(60, 0, shares, ring)).toBe(0); // three o'clock
    expect(segmentAt(-42, 42, shares, ring)).toBe(1); // half past seven
    expect(segmentAt(-42, -42, shares, ring)).toBe(2);
    expect(segmentAt(10, 10, shares, ring)).toBeNull(); // the hole
    expect(segmentAt(80, 0, shares, ring)).toBeNull();
    // Turned so the second segment sits at the top.
    expect(segmentAt(0, -60, shares, ring, rotationFor(shares, 1))).toBe(1);
  });

  it('turns the short way round', () => {
    expect(shortestTurn(0, -350)).toBe(10);
    expect(shortestTurn(-350, -10)).toBe(-370);
    expect(shortestTurn(20, 20)).toBe(20);
  });
});

describe('categories', () => {
  it('groups live pieces, biggest first', () => {
    const of = (category: Category) => piece({ category });
    const rows = categoryBreakdown([
      of('jeans'),
      of('skirts'),
      of('tshirts'),
      piece({ category: 'shoes', status: 'archived' }),
    ]);
    expect(rows.map((r) => [r.label, r.count])).toEqual([
      ['Bottoms', 2],
      ['Tops', 1],
    ]);
    expect(rows[0]!.share).toBeCloseTo(2 / 3);
  });
});

describe('wears', () => {
  it('ranks most worn and skips the never-worn', () => {
    const a = piece({ wearCount: 5 });
    const b = piece({ wearCount: 9 });
    expect(mostWorn([a, b, piece()]).map((i) => i.id)).toEqual([b.id, a.id]);
  });

  it('ranks least worn by wears then idleness, ignoring new arrivals', () => {
    const fresh = piece({ createdAt: addDays(NOW, -3) });
    const old = piece({ createdAt: addDays(NOW, -300) });
    const newer = piece({ createdAt: addDays(NOW, -100) });
    const worn = piece({ wearCount: 2, lastWornAt: addDays(NOW, -5) });
    expect(leastWorn([worn, newer, fresh, old], NOW).map((i) => i.id)).toEqual([old.id, newer.id, worn.id]);
    expect(leastWorn([fresh, old], NOW)).toHaveLength(2);
  });

  it('finds the best cost per wear in one currency', () => {
    const tee = piece({ price: 28, wearCount: 40 });
    const coat = piece({ price: 200, wearCount: 20 });
    const euro = piece({ price: 1, wearCount: 50, currency: 'EUR' });
    const unworn = piece({ price: 1 });
    const best = bestCostPerWear([coat, euro, unworn, tee], 'USD');
    expect(best.map((b) => b.item.id)).toEqual([tee.id, coat.id]);
    expect(best[0]!.perWear).toBeCloseTo(0.7);
  });
});

describe('worn share', () => {
  const day = (ago: number) => toDayKey(addDays(NOW, -ago));

  it('counts distinct pieces inside the window, today included', () => {
    const [a, b, c, d] = [piece(), piece(), piece(), piece()];
    const wear = [
      { date: day(0), itemIds: [a.id] },
      { date: day(29), itemIds: [a.id, b.id] },
      { date: day(30), itemIds: [c.id] },
    ];
    const share = wornShare([a, b, c, d], wear, NOW, 30);
    expect(share).toEqual({ worn: 2, total: 4, percent: 50, previousPercent: 25 });
    expect(wornTrend(share, 30)).toBe('up from 25% the 30 days before');
  });

  it('compares against the pieces owned at the time', () => {
    const a = piece();
    const bought = piece({ createdAt: addDays(NOW, -10) });
    const gone = piece({ status: 'archived', statusChangedAt: addDays(NOW, -5) });
    const wear = [
      { date: day(1), itemIds: [a.id, bought.id] },
      { date: day(40), itemIds: [a.id] },
    ];
    // Then: a and gone (1 of 2). Now: a and bought (2 of 2).
    expect(wornShare([a, bought, gone], wear, NOW, 30)).toEqual({
      worn: 2,
      total: 2,
      percent: 100,
      previousPercent: 50,
    });
  });

  it('has nothing to compare with before logging began', () => {
    const a = piece();
    const share = wornShare([a], [{ date: day(2), itemIds: [a.id] }], NOW, 30);
    expect(share.previousPercent).toBeNull();
    expect(wornTrend(share, 30)).toBeNull();
    expect(wornShare([], [], NOW, 30).percent).toBe(0);
  });
});

describe('spending', () => {
  it('adds up each month by purchase date, archived pieces included', () => {
    const items = [
      piece({ price: 100, purchaseDate: new Date(2026, 9, 1) }),
      piece({ price: 50, purchaseDate: new Date(2026, 9, 31), status: 'archived' }),
      piece({ price: 30, purchaseDate: new Date(2026, 4, 1) }),
      piece({ price: 999, purchaseDate: new Date(2026, 3, 30) }), // too early
      piece({ price: 80, currency: 'EUR', purchaseDate: new Date(2026, 8, 2) }),
      piece({ price: null, purchaseDate: new Date(2026, 9, 2) }),
    ];
    const s = spendingByMonth(items, NOW, 'USD');
    expect(s.months.map((m) => [m.key, m.total])).toEqual([
      ['2026-05', 30],
      ['2026-06', 0],
      ['2026-07', 0],
      ['2026-08', 0],
      ['2026-09', 0],
      ['2026-10', 150],
    ]);
    expect(s.total).toBe(180);
    expect(s.otherCurrency).toBe(1);
    expect(defaultMonth(s)).toBe(5);
  });

  it('crosses the new year and copes with an empty closet', () => {
    const s = spendingByMonth([], new Date(2027, 1, 28), 'USD');
    expect(s.months.map((m) => m.key)).toEqual(['2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02']);
    expect(defaultMonth(s)).toBe(5);
  });

  it('adds up in the preferred currency when it is used, else the most common', () => {
    const eur = piece({ price: 10, currency: 'EUR' });
    const usd = piece({ price: 10, currency: 'USD' });
    expect(mainCurrency([eur, eur, usd], 'USD')).toBe('USD');
    expect(mainCurrency([eur, eur, usd], 'GBP')).toBe('EUR');
    expect(mainCurrency([], 'GBP')).toBe('GBP');
  });
});

describe('against the demo wardrobe', () => {
  const plan = buildDemoPlan(NOW);
  const items: InsightItem[] = plan.items.map((i) => ({ ...i, id: i.slug }));
  const wear = plan.wearLogs.map((l) => ({ date: l.date, itemIds: l.slugs }));

  it('matches counts taken straight from the seed file', () => {
    const shares = categoryBreakdown(items);
    expect(shares.reduce((s, r) => s + r.count, 0)).toBe(SEED_GARMENTS.length);
    const shoes = SEED_GARMENTS.filter((g) => g.category === 'shoes').length;
    expect(shares.find((r) => r.group === 'shoes')!.count).toBe(shoes);
    const colours = paletteShares(items, 99);
    const black = SEED_GARMENTS.filter((g) => g.colors[0] === 'Black').length;
    expect(colours.find((c) => c.name === 'Black')!.count).toBe(black);
  });

  it('matches wears recounted from the logs', () => {
    const top = mostWorn(items, 1)[0]!;
    expect(top.wearCount).toBe(wear.filter((w) => w.itemIds.includes(top.id)).length);
    const cutoff = toDayKey(addDays(NOW, -29));
    const recent = new Set(wear.filter((w) => w.date >= cutoff).flatMap((w) => [...w.itemIds]));
    expect(wornShare(items, wear, NOW, 30).worn).toBe(recent.size);
  });
});
