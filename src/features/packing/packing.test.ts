import { buildDemoPlan } from '@/db/seed/demo-plan';
import type { SuggestItem } from '@/features/suggestions/garments';
import type { DayForecast } from '@/features/weather/types';
import { addDays, toDayKey } from '@/lib/dates';

import {
  datesLine,
  daysOf,
  departureLine,
  nightsOf,
  packLines,
  packProgress,
  packSections,
  tripName,
  tripProblem,
  type TripRow,
} from './list';
import { headline, packTargets, seasonalBand, suggestPacking, targetsLine, tripWeather } from './suggest';

const NOW = new Date(2026, 9, 5, 9); // Mon 5 Oct 2026
const day = (offset: number) => toDayKey(addDays(NOW, offset));
const plan = buildDemoPlan(NOW);
const ITEMS: SuggestItem[] = plan.items.map((i) => ({ ...i, id: i.slug }));
const byId = new Map(ITEMS.map((i) => [i.id, i]));
const OUTFITS = new Map(plan.outfits.map((o) => [o.key, o.pieces.map((p) => p.slug)]));
const ROWS: TripRow[] = plan.trip.entries.map((e, i) => ({
  id: `r${i}`,
  itemId: e.slug ?? null,
  outfitId: e.outfitKey ?? null,
  quantity: e.quantity,
  packed: e.packed,
}));

const forecast = (offset: number, over: Partial<DayForecast> = {}): DayForecast => ({
  date: day(offset),
  code: 1,
  maxC: 21,
  minC: 13,
  feelsMaxC: 21,
  feelsMinC: 13,
  precipitationProbability: 5,
  ...over,
});
const wet = { code: 63, precipitationProbability: 80 };

describe('the list', () => {
  it('lists each garment once, however many outfits use it', () => {
    const lines = packLines(ROWS, byId, OUTFITS);
    const ids = lines.map((l) => l.piece.id);
    expect(new Set(ids).size).toBe(ids.length);
    const shirt = lines.find((l) => l.piece.id === 'ecru-linen-shirt')!;
    expect(shirt).toMatchObject({ rowId: 'r2', packed: true, outfitIds: ['ecru-navy'] });
    // Only in an outfit: no row of its own, not packed.
    expect(lines.find((l) => l.piece.id === 'denim-jacket')).toMatchObject({ rowId: null, packed: false, quantity: 1 });
  });

  it('counts quantities', () => {
    const lines = packLines(ROWS, byId, OUTFITS);
    const { total, packed } = packProgress(lines);
    expect(total).toBe(lines.length + 1); // two white tees
    // Counted by hand from the seed: shirt, 2 tees, jeans, trousers, dress, sneakers, blazer, tote, pendant.
    expect(packed).toBe(10);
  });

  it('lets a piece’s own row overrule its outfit, and an outfit pack its pieces', () => {
    const rows: TripRow[] = [
      { id: 'o', itemId: null, outfitId: 'ecru-navy', quantity: 1, packed: true },
      { id: 'i', itemId: 'navy-blazer', outfitId: null, quantity: 1, packed: false },
    ];
    const lines = packLines(rows, byId, OUTFITS);
    expect(lines.find((l) => l.piece.id === 'navy-blazer')!.packed).toBe(false);
    expect(lines.find((l) => l.piece.id === 'stone-chinos')!.packed).toBe(true);
  });

  it('drops pieces and outfits that no longer exist', () => {
    const rows: TripRow[] = [
      { id: 'a', itemId: 'gone', outfitId: null, quantity: 1, packed: false },
      { id: 'b', itemId: null, outfitId: 'gone', quantity: 1, packed: false },
    ];
    expect(packLines(rows, byId, OUTFITS)).toEqual([]);
    expect(packProgress([])).toEqual({ total: 0, packed: 0 });
  });

  it('groups by what you reach for, dresses with bottoms', () => {
    const sections = packSections(packLines(ROWS, byId, OUTFITS));
    expect(sections.map((s) => s.label)).toEqual(['Tops', 'Bottoms & dresses', 'Shoes', 'Layers', 'Accessories']);
    expect(sections[1]!.lines.some((l) => l.piece.id === 'rust-slip-dress')).toBe(true);
  });
});

describe('dates', () => {
  const trip = { startDate: day(11), endDate: day(15) };
  it('counts nights and days', () => {
    expect(nightsOf(trip)).toBe(4);
    expect(daysOf(trip)).toHaveLength(5);
    expect(datesLine(trip, 'en-GB')).toBe('16 Oct – 20 Oct · 4 nights');
    expect(datesLine({ startDate: day(1), endDate: day(1) }, 'en-GB')).toBe('6 Oct · Day trip');
  });

  it('says when you leave', () => {
    expect(departureLine(trip, NOW)).toBe('you leave in 11 days');
    expect(departureLine(trip, addDays(NOW, 10))).toBe('you leave tomorrow');
    expect(departureLine(trip, addDays(NOW, 13))).toBe('you’re there now');
    expect(departureLine(trip, addDays(NOW, 16))).toBe('you got back yesterday');
  });

  it('checks and names a trip', () => {
    const draft = { name: '', destination: 'Lisbon, Portugal', latitude: null, longitude: null, ...trip };
    expect(tripProblem(draft)).toBeNull();
    expect(tripName(draft)).toBe('Lisbon');
    expect(tripName({ ...draft, name: '  Anna’s   wedding ' })).toBe('Anna’s wedding');
    expect(tripProblem({ ...draft, destination: ' ' })).toMatch(/Where/);
    expect(tripProblem({ ...draft, endDate: day(3) })).toMatch(/before/);
  });
});

describe('targets', () => {
  it('packs about a top a night and half as many bottoms', () => {
    expect(packTargets(4, 'mild', false)).toEqual({ tops: 4, bottoms: 2, shoes: 2, layers: 1 });
    expect(packTargets(0, 'hot', false)).toEqual({ tops: 1, bottoms: 1, shoes: 1, layers: 0 });
    expect(packTargets(21, 'cold', false)).toMatchObject({ tops: 8, bottoms: 4 });
    expect(packTargets(3, 'hot', true).layers).toBe(1);
    expect(targetsLine(4, packTargets(4, 'mild', false))).toBe(
      '4 nights: about 4 tops, 2 bottoms, 2 pairs of shoes and a layer.',
    );
  });
});

describe('weather', () => {
  it('reads the forecast, or the usual season when it is too far out', () => {
    expect(tripWeather([])).toBeNull();
    expect(tripWeather([forecast(1), forecast(2, wet)])).toMatchObject({ band: 'mild', rainyDays: [day(2)], days: 2 });
    expect(seasonalBand('2027-01-10', 60)).toBe('cold');
    expect(seasonalBand('2027-01-10', -34)).toBe('hot');
    expect(seasonalBand('2027-01-10', 5)).toBe('hot');
  });

  it('leads with the rain and what is missing for it', () => {
    const w = tripWeather([forecast(4), forecast(5, wet)])!; // Saturday
    const none = { waterproofLayer: false, closedShoes: false, warm: false };
    expect(headline(w, none, 'mild', 'celsius', 'en-GB')).toBe(
      'Rain on Saturday — pack a light rain layer and closed shoes.',
    );
    expect(headline(w, { ...none, waterproofLayer: true, closedShoes: true }, 'mild', 'celsius', 'en-GB')).toBe(
      'Rain on Saturday — you’ve packed for it.',
    );
    const icy = { ...w, band: 'cold' as const };
    expect(headline(icy, none, 'cold', 'celsius', 'en-GB')).toBe(
      'Cold, with rain on Saturday — pack a rain layer, something warm and closed shoes.',
    );
    expect(headline(icy, { ...none, warm: true }, 'cold', 'celsius', 'en-GB')).toBe(
      'Cold, with rain on Saturday — pack a rain layer and closed shoes.',
    );
    expect(headline(null, none, 'cold', 'celsius')).toBe('No forecast yet, but it’s usually cold then.');
  });
});

describe('suggested pieces', () => {
  const trip = { startDate: day(1), endDate: day(5) };
  const base = { trip, latitude: 38.7, items: ITEMS, unit: 'celsius' as const, locale: 'en-GB' };

  it('answers rain with a waterproof layer and closed shoes', () => {
    const sneakers = { ...byId.get('white-sneakers')!, name: 'Canvas sneakers', quantity: 1 };
    const advice = suggestPacking({ ...base, forecast: [forecast(1, wet)], packed: [sneakers] });
    expect(advice.pieces[0]!.item.id).toBe('stone-trench');
    // The trench is at the dry cleaner in the demo wardrobe: still the answer, but say so.
    expect(advice.pieces[0]!.reason).toMatch(/^Water-resistant.*at the cleaner now$/);
    expect(advice.pieces[1]!.reason).toMatch(/^Closed shoes/);
  });

  it('fills the gaps for the length of the trip, never repeating the list', () => {
    const packed = ['white-tee', 'indigo-jeans'].map((id) => ({ ...byId.get(id)!, quantity: 1 }));
    const advice = suggestPacking({ ...base, forecast: [forecast(1)], packed });
    const ids = advice.pieces.map((p) => p.item.id);
    expect(ids).not.toContain('white-tee');
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeLessThanOrEqual(6);
    const lent = ITEMS.filter((i) => ['lent', 'storage', 'archived'].includes(i.status)).map((i) => i.id);
    expect(ids.filter((id) => lent.includes(id))).toEqual([]);
  });

  it('has nothing to add once the list covers the trip', () => {
    const lines = packLines(ROWS, byId, OUTFITS);
    const packed = lines.map((l) => ({ ...l.piece, quantity: l.quantity }));
    const advice = suggestPacking({ ...base, forecast: [forecast(1)], packed });
    expect(advice.counts.tops).toBeGreaterThanOrEqual(advice.targets.tops);
    expect(advice.pieces).toEqual([]);
  });

  it('keeps knits and heavy coats out of a hot trip', () => {
    const hot = { maxC: 33, minC: 24, feelsMaxC: 35, feelsMinC: 25 };
    const advice = suggestPacking({ ...base, forecast: [forecast(1, hot)], packed: [] });
    expect(advice.pieces.length).toBeGreaterThan(0);
    for (const { item } of advice.pieces) expect(['coats', 'knitwear']).not.toContain(item.category);
  });

  it('keeps summer pieces out of the cold', () => {
    const cold = { maxC: 3, minC: -4, feelsMaxC: 0, feelsMinC: -8 };
    const advice = suggestPacking({ ...base, forecast: [forecast(1, cold)], packed: [] });
    expect(advice.headline).toBe('Cold, -4° to 3° — pack something warm.');
    expect(advice.pieces[0]!.reason).toMatch(/^Warm/);
    for (const { item } of advice.pieces) expect(item.seasons).not.toEqual(['spring', 'summer']);
  });
});
