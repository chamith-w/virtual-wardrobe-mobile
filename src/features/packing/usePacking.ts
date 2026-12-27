import { and, asc, eq, inArray, isNull, ne } from 'drizzle-orm';
import { useEffect, useState } from 'react';

import { db } from '@/db/client';
import { useLiveData } from '@/db/live';
import { items, outfitItems, outfits, tripItems, trips, type Trip } from '@/db/schema';
import { useLookItems, type LookItem } from '@/features/suggestions/useLookItems';
import { fetchDailyRange, FORECAST_DAYS } from '@/features/weather/openMeteo';
import type { DayForecast } from '@/features/weather/types';
import { addDays, toDayKey, type DayKey } from '@/lib/dates';

import { packLines, packProgress, type PackPiece, type Progress, type TripRow } from './list';

const tripColumns = {
  id: trips.id,
  name: trips.name,
  destination: trips.destination,
  startDate: trips.startDate,
  endDate: trips.endDate,
};

export type TripWithProgress = Pick<Trip, keyof typeof tripColumns> & Progress;

/** The live rows of some trips, with the pieces of the outfits on them. */
async function loadRows(tripIds: readonly string[]) {
  if (tripIds.length === 0) return { rows: [], outfitPieces: new Map<string, string[]>() };
  const rows = await db
    .select({
      id: tripItems.id,
      tripId: tripItems.tripId,
      itemId: tripItems.itemId,
      outfitId: tripItems.outfitId,
      quantity: tripItems.quantity,
      packed: tripItems.packed,
    })
    .from(tripItems)
    .leftJoin(outfits, eq(outfits.id, tripItems.outfitId))
    .where(and(isNull(tripItems.deletedAt), inArray(tripItems.tripId, [...tripIds]), isNull(outfits.deletedAt)))
    .orderBy(asc(tripItems.createdAt));
  const outfitIds = [...new Set(rows.flatMap((r) => r.outfitId ?? []))];
  const links =
    outfitIds.length > 0
      ? await db
          .select({ outfitId: outfitItems.outfitId, itemId: outfitItems.itemId })
          .from(outfitItems)
          .where(and(isNull(outfitItems.deletedAt), inArray(outfitItems.outfitId, outfitIds)))
          .orderBy(asc(outfitItems.zIndex))
      : [];
  const outfitPieces = new Map<string, string[]>();
  for (const l of links) outfitPieces.set(l.outfitId, [...(outfitPieces.get(l.outfitId) ?? []), l.itemId]);
  return { rows, outfitPieces };
}

/** Every trip, soonest first, with how much is packed (counted as the packing list counts it). */
export function useTrips() {
  return useLiveData(
    async () => {
      const list = await db
        .select(tripColumns)
        .from(trips)
        .where(isNull(trips.deletedAt))
        .orderBy(asc(trips.startDate));
      const { rows, outfitPieces } = await loadRows(list.map((t) => t.id));
      const pieces = await db
        .select({ id: items.id, category: items.category })
        .from(items)
        .where(and(isNull(items.deletedAt), ne(items.status, 'archived')));
      const byId = new Map<string, PackPiece>(pieces.map((p) => [p.id, p]));
      return list.map((t): TripWithProgress => ({
        ...t,
        ...packProgress(
          packLines(
            rows.filter((r) => r.tripId === t.id),
            byId,
            outfitPieces,
          ),
        ),
      }));
    },
    [trips, tripItems, outfits, outfitItems, items],
    [],
    [] as TripWithProgress[],
  );
}

type TripList = { trip: Trip | null; rows: TripRow[]; outfitPieces: Map<string, string[]> };

/** One trip and its packing list, a line per garment. */
export function useTrip(id: string) {
  const { data, loaded } = useLiveData(
    async (): Promise<TripList> => {
      const [trip] = await db
        .select()
        .from(trips)
        .where(and(eq(trips.id, id), isNull(trips.deletedAt)))
        .limit(1);
      return trip ? { trip, ...(await loadRows([id])) } : { trip: null, rows: [], outfitPieces: new Map() };
    },
    [trips, tripItems, outfits, outfitItems],
    [id],
    { trip: null, rows: [], outfitPieces: new Map() } as TripList,
  );
  const look = useLookItems();
  const lines = packLines<LookItem>(data.rows, look.byId, data.outfitPieces);
  return { ...data, lines, items: look.items, loaded: loaded && look.loaded };
}

export type TripForecast =
  | { state: 'loading' }
  /** The trip is over, or starts after the ~16 days a forecast covers. */
  | { state: 'too_far'; from: DayKey }
  | { state: 'no_place' }
  | { state: 'failed' }
  | { state: 'ready'; days: DayForecast[] };

const FRESH_MS = 30 * 60_000;
const cache = new Map<string, { at: number; days: DayForecast[] }>();

/** The first day a forecast for the trip will exist. */
export function forecastOpens(startDate: DayKey): DayKey {
  const [y, m, d] = startDate.split('-').map(Number) as [number, number, number];
  return toDayKey(addDays(new Date(y, m - 1, d), -(FORECAST_DAYS - 1)));
}

/** The forecast for the trip's own dates at its destination, for the days that are within reach. */
export function useTripForecast(
  trip: Pick<Trip, 'latitude' | 'longitude' | 'startDate' | 'endDate'> | null,
  today: DayKey,
): TripForecast & { retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; days: DayForecast[] | null } | null>(null);
  const { latitude = null, longitude = null, startDate = '', endDate = '' } = trip ?? {};
  const placed = latitude !== null && longitude !== null;
  const reachable = trip !== null && endDate >= today && forecastOpens(startDate) <= today;
  const key = placed && reachable ? [latitude, longitude, startDate, endDate, today].join('|') : null;

  useEffect(() => {
    if (!key || latitude === null || longitude === null) return;
    let alive = true;
    const hit = cache.get(key);
    const load =
      hit && Date.now() - hit.at < FRESH_MS
        ? Promise.resolve(hit.days)
        : fetchDailyRange(latitude, longitude, startDate < today ? today : startDate, endDate).then((days) => {
            cache.set(key, { at: Date.now(), days });
            return days;
          });
    load.then(
      (days) => alive && setResult({ key, days }),
      // Offline: an older answer beats none.
      () => alive && setResult({ key, days: cache.get(key)?.days ?? null }),
    );
    return () => {
      alive = false;
    };
  }, [key, latitude, longitude, startDate, endDate, today, attempt]);

  const retry = () => {
    setResult(null);
    setAttempt((n) => n + 1);
  };
  if (!trip) return { state: 'loading', retry };
  if (!placed) return { state: 'no_place', retry };
  if (!reachable) return { state: 'too_far', from: forecastOpens(startDate), retry };
  if (!result || result.key !== key) return { state: 'loading', retry };
  if (!result.days) return { state: 'failed', retry };
  // It opens later today: the service's day turns over in UTC.
  if (result.days.length === 0) return { state: 'too_far', from: forecastOpens(startDate), retry };
  return { state: 'ready', days: result.days, retry };
}
