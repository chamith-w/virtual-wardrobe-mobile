/**
 * What to pack, from the trip's length and weather: about a top a night, half
 * as many bottoms, one or two pairs of shoes, layers for the temperature, and
 * a waterproof layer with closed shoes when it rains. Then the pieces that
 * fill the gaps, picked for the season and for how much of the bag they go
 * with. Pure — safe to import from tests.
 */
import type { ItemStatus } from '@/features/items/catalog';
import {
  isKnit,
  isRainShy,
  isSummerOnly,
  isWaterproof,
  layerWarmth,
  slotOf,
  type Slot,
  type SuggestItem,
} from '@/features/suggestions/garments';
import { colorHarmony } from '@/features/suggestions/harmony';
import { piecesThatPair } from '@/features/suggestions/pairs';
import { bandFor, isRainy, seasonFor, type Band } from '@/features/suggestions/weather';
import { daytimeFeelsLike } from '@/features/weather/forecast';
import type { DayForecast } from '@/features/weather/types';
import { formatTemp } from '@/features/weather/units';
import { fromDayKey, type DayKey } from '@/lib/dates';
import type { TemperatureUnit } from '@/store/preferences';

import { nightsOf } from './list';

export type TripWeather = {
  band: Band;
  rainyDays: DayKey[];
  maxC: number;
  minC: number;
  /** How many of the trip's days the forecast covers. */
  days: number;
};

/** The trip's weather in brief; null when no day is within the forecast. */
export function tripWeather(days: readonly DayForecast[]): TripWeather | null {
  if (days.length === 0) return null;
  const feels = days.map(daytimeFeelsLike);
  const mean = feels.reduce((s, f) => s + f, 0) / feels.length;
  return {
    band: bandFor(mean),
    rainyDays: days
      .filter((d) =>
        isRainy({ feelsLikeC: d.maxC, precipitationProbability: d.precipitationProbability, code: d.code }),
      )
      .map((d) => d.date),
    maxC: Math.max(...days.map((d) => d.maxC)),
    minC: Math.min(...days.map((d) => d.minC)),
    days: days.length,
  };
}

/** With no forecast, what the season there is usually like. */
export function seasonalBand(startDate: DayKey, latitude: number | null): Band {
  const season = seasonFor(fromDayKey(startDate), latitude);
  if (latitude !== null && Math.abs(latitude) < 20) return 'hot';
  return season === 'winter' ? 'cold' : season === 'summer' ? 'hot' : 'mild';
}

export type Targets = { tops: number; bottoms: number; shoes: number; layers: number };

export const MAX_TOPS = 8;
export const MAX_BOTTOMS = 4;

/** How much to pack. Past a week or so you'll be doing laundry, so the numbers level off. */
export function packTargets(nights: number, band: Band, rain: boolean): Targets {
  return {
    tops: Math.min(MAX_TOPS, Math.max(1, nights)),
    bottoms: Math.min(MAX_BOTTOMS, Math.max(1, Math.ceil(nights / 2))),
    shoes: nights >= 3 ? 2 : 1,
    layers: band === 'hot' ? (rain ? 1 : 0) : 1,
  };
}

export type PackedPiece = SuggestItem & { quantity: number };

type Counts = Targets & { waterproofLayer: boolean; closedShoes: boolean; warm: boolean };

const OPEN_SHOES = /\b(sandals?|slides?|flip-?flops?|mules?|espadrilles?|slingbacks?)\b/;

/** Shoes that can take a wet pavement: covered, and not suede or canvas. */
export function isClosedShoe(item: SuggestItem): boolean {
  if (slotOf(item) !== 'shoes' || isRainShy(item)) return false;
  return !OPEN_SHOES.test([item.name, item.subcategory, ...item.tags].filter(Boolean).join(' ').toLowerCase());
}

/** What the list already covers. A dress does the work of a top and a bottom. */
export function packCounts(packed: readonly PackedPiece[]): Counts {
  const sum = (slot: Slot) => packed.filter((p) => slotOf(p) === slot).reduce((s, p) => s + p.quantity, 0);
  const dresses = sum('dress');
  return {
    tops: sum('top') + dresses,
    bottoms: sum('bottom') + dresses,
    shoes: sum('shoes'),
    layers: sum('layer'),
    waterproofLayer: packed.some((p) => slotOf(p) === 'layer' && isWaterproof(p)),
    closedShoes: packed.some(isClosedShoe),
    warm: packed.some((p) => isKnit(p) || layerWarmth(p) === 'heavy'),
  };
}

export type PackSuggestion<T> = { item: T; reason: string };

export type PackAdvice<T> = {
  headline: string;
  /** "4 nights: about 4 tops, 2 bottoms and 2 pairs of shoes." */
  targetsLine: string;
  targets: Targets;
  counts: Counts;
  pieces: PackSuggestion<T>[];
  weather: TripWeather | null;
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function join(parts: readonly string[]): string {
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

export function targetsLine(nights: number, t: Targets): string {
  const parts = [
    plural(t.tops, 'top'),
    plural(t.bottoms, 'bottom'),
    t.shoes === 1 ? 'a pair of shoes' : `${t.shoes} pairs of shoes`,
  ];
  if (t.layers > 0) parts.push('a layer');
  const length = nights === 0 ? 'A day trip' : plural(nights, 'night');
  return `${length}: about ${join(parts)}.`;
}

function rainDays(days: readonly DayKey[], total: number, locale?: string): string {
  if (days.length > 2) return days.length >= total ? 'every day' : `on ${days.length} days`;
  const names = days.map((d) => fromDayKey(d).toLocaleDateString(locale, { weekday: 'long' }));
  return `on ${join(names)}`;
}

/** The one thing to know, first: rain (and whether it's a cold rain), then cold, then heat. */
export function headline(
  weather: TripWeather | null,
  counts: Pick<Counts, 'waterproofLayer' | 'closedShoes' | 'warm'>,
  band: Band,
  unit: TemperatureUnit,
  locale?: string,
): string {
  if (!weather) {
    const usual = { hot: 'it’s usually hot', mild: 'it’s usually mild', cold: 'it’s usually cold' }[band];
    return `No forecast yet, but ${usual} then.`;
  }
  const range = `${formatTemp(weather.minC, unit)} to ${formatTemp(weather.maxC, unit)}`;
  if (weather.rainyDays.length > 0) {
    const cold = weather.band === 'cold';
    const when = `${cold ? 'Cold, with rain' : 'Rain'} ${rainDays(weather.rainyDays, weather.days, locale)}`;
    const missing = [
      counts.waterproofLayer ? null : cold ? 'a rain layer' : 'a light rain layer',
      cold && !counts.warm ? 'something warm' : null,
      counts.closedShoes ? null : 'closed shoes',
    ].filter((x): x is string => x !== null);
    return missing.length > 0 ? `${when} — pack ${join(missing)}.` : `${when} — you’ve packed for it.`;
  }
  if (weather.band === 'cold')
    return counts.warm ? `Cold, ${range} — you’ve something warm.` : `Cold, ${range} — pack something warm.`;
  if (weather.band === 'hot') return `Hot and dry, up to ${formatTemp(weather.maxC, unit)} — keep it light.`;
  return `Mild and dry, ${range} — a light layer for the evenings.`;
}

/** Where a piece can be and still make the trip, with what to say if it isn't at home. */
const PACKABLE: Partial<Record<ItemStatus, string | null>> = {
  in_wardrobe: null,
  worn: null,
  laundry: 'in the wash now',
  dry_cleaner: 'at the cleaner now',
};

export const MAX_SUGGESTIONS = 6;

export type SuggestPackingInput<T extends SuggestItem> = {
  trip: { startDate: DayKey; endDate: DayKey };
  latitude: number | null;
  forecast: readonly DayForecast[];
  /** What's on the list already. */
  packed: readonly PackedPiece[];
  /** Everything in the closet. */
  items: readonly T[];
  unit: TemperatureUnit;
  locale?: string;
};

export function suggestPacking<T extends SuggestItem>(input: SuggestPackingInput<T>): PackAdvice<T> {
  const { trip, latitude, forecast, packed, items, unit, locale } = input;
  const nights = nightsOf(trip);
  const weather = tripWeather(forecast);
  const band = weather?.band ?? seasonalBand(trip.startDate, latitude);
  const rain = (weather?.rainyDays.length ?? 0) > 0;
  const season = seasonFor(fromDayKey(trip.startDate), latitude);
  const targets = packTargets(nights, band, rain);
  const counts = packCounts(packed);

  const taken = new Set(packed.map((p) => p.id));
  const bag: SuggestItem[] = [...packed];
  const pieces: PackSuggestion<T>[] = [];

  const score = (item: T): number => {
    const pairs = piecesThatPair(item, bag).length;
    let s = bag.length > 0 ? pairs / bag.length : 0;
    const main = item.colors[0];
    if (bag.length > 0) s += 0.5 * (bag.reduce((t, b) => t + colorHarmony(b.colors[0], main).score, 0) / bag.length);
    s += item.seasons.length === 0 ? 0.2 : item.seasons.includes(season) ? 0.5 : -0.8;
    if (item.occasions.includes('travel')) s += 0.3;
    if (item.isFavorite) s += 0.15;
    if (item.status !== 'in_wardrobe') s -= 0.2;
    if (band === 'hot' && (isKnit(item) || layerWarmth(item) === 'heavy')) s -= 0.9;
    if (band === 'cold') s += isSummerOnly(item) ? -0.5 : isKnit(item) || layerWarmth(item) === 'heavy' ? 0.4 : 0;
    if (band === 'mild' && layerWarmth(item) === 'heavy') s -= 0.5;
    if (rain && isWaterproof(item)) s += 0.4;
    return s;
  };
  /** Better to suggest nothing than a cable knit for a heatwave or a silk skirt for snow. */
  const suits = (item: T): boolean => {
    if (band === 'hot') return !isKnit(item) && layerWarmth(item) !== 'heavy';
    if (band === 'cold') return !isSummerOnly(item);
    return true;
  };

  const take = (wanted: number, fits: (item: T) => boolean, why: string | null) => {
    for (let i = 0; i < wanted && pieces.length < MAX_SUGGESTIONS; i++) {
      const best = items
        .filter((x) => !taken.has(x.id) && x.status in PACKABLE && suits(x) && fits(x))
        .map((item) => ({ item, s: score(item) }))
        .sort((a, b) => b.s - a.s || a.item.id.localeCompare(b.item.id))[0];
      if (!best) return;
      const pairs = piecesThatPair(best.item, packed).length;
      const goes = pairs > 0 ? `goes with ${plural(pairs, 'piece')} you’re packing` : null;
      const reason = [why, goes, PACKABLE[best.item.status]].filter(Boolean).join(' · ') || 'Suits the season';
      pieces.push({ item: best.item, reason: reason.charAt(0).toUpperCase() + reason.slice(1) });
      taken.add(best.item.id);
      bag.push(best.item);
    }
  };

  // Rain first: it's the gap you'd regret. What it adds also fills the general gaps.
  if (rain && !counts.waterproofLayer) take(1, (i) => slotOf(i) === 'layer' && isWaterproof(i), 'Water-resistant');
  if (rain && !counts.closedShoes) take(1, isClosedShoe, 'Closed shoes');
  if (band === 'cold' && !counts.warm) take(1, (i) => isKnit(i) || layerWarmth(i) === 'heavy', 'Warm');
  const added = (slot: Slot) => pieces.filter((p) => slotOf(p.item) === slot).length;
  take(targets.tops - counts.tops - added('top'), (i) => slotOf(i) === 'top', null);
  take(targets.bottoms - counts.bottoms - added('bottom'), (i) => slotOf(i) === 'bottom', null);
  take(targets.shoes - counts.shoes - added('shoes'), (i) => slotOf(i) === 'shoes', null);
  take(targets.layers - counts.layers - added('layer'), (i) => slotOf(i) === 'layer', 'A layer');

  return {
    headline: headline(weather, counts, band, unit, locale),
    targetsLine: targetsLine(nights, targets),
    targets,
    counts,
    pieces,
    weather,
  };
}
