import { and, asc, isNull, ne } from 'drizzle-orm';

import { db } from '@/db/client';
import { useLiveData } from '@/db/live';
import { items } from '@/db/schema';
import { useWeatherStore } from '@/features/weather/store';

import { bringBack, halfOn, packAway } from './rotation';

const columns = {
  id: items.id,
  name: items.name,
  thumbUri: items.thumbUri,
  seasons: items.seasons,
  status: items.status,
};

/** What seasonal rotation would move today, both ways. */
export function useRotation(now: Date) {
  // The hemisphere comes from wherever the weather is for; without one, the north.
  const latitude = useWeatherStore((s) => s.forecast?.place.latitude ?? null);
  const { data, loaded } = useLiveData(
    () =>
      db
        .select(columns)
        .from(items)
        .where(and(isNull(items.deletedAt), ne(items.status, 'archived')))
        .orderBy(asc(items.createdAt)),
    [items],
    [],
    [],
  );
  const half = halfOn(now, latitude);
  return { half, away: packAway(data, half), back: bringBack(data, half), loaded };
}

export type RotationPiece = ReturnType<typeof useRotation>['away']['move'][number];
