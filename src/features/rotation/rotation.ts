/**
 * Seasonal rotation: the year in two halves. Pieces tagged only for the other
 * half go into Storage; when the year turns, they come back. Pure — safe to
 * import from tests.
 */
import type { ItemStatus, Season } from '@/features/items/catalog';
import { seasonFor } from '@/features/suggestions/weather';

/** Spring and summer, or autumn and winter. */
export type Half = 'warm' | 'cool';

export const HALF_SEASONS: Record<Half, readonly Season[]> = {
  warm: ['spring', 'summer'],
  cool: ['autumn', 'winter'],
};
export const HALF_LABEL: Record<Half, string> = { warm: 'summer', cool: 'winter' };

export const otherHalf = (half: Half): Half => (half === 'warm' ? 'cool' : 'warm');

/** The half of the year `date` falls in, flipped south of the equator. */
export function halfOn(date: Date, latitude: number | null): Half {
  return HALF_SEASONS.warm.includes(seasonFor(date, latitude)) ? 'warm' : 'cool';
}

type Seasonal = { seasons: readonly Season[] };
type Piece = Seasonal & { status: ItemStatus };

/** Tagged, and only for the half that isn't `now`. Pieces with no season are for all year. */
export function isOffSeason(item: Seasonal, now: Half): boolean {
  return item.seasons.length > 0 && item.seasons.every((s) => HALF_SEASONS[otherHalf(now)].includes(s));
}

export type PackAway<T> = {
  /** In the wardrobe, ready to go into Storage. */
  move: T[];
  /** Off-season too, but worn, lent, in the wash or at the cleaner: they stay where they are. */
  out: T[];
};

export function packAway<T extends Piece>(items: readonly T[], now: Half): PackAway<T> {
  const off = items.filter((i) => isOffSeason(i, now) && i.status !== 'archived' && i.status !== 'storage');
  return { move: off.filter((i) => i.status === 'in_wardrobe'), out: off.filter((i) => i.status !== 'in_wardrobe') };
}

export type BringBack<T> = {
  /** Tagged for the season it is now: preselected. */
  inSeason: T[];
  /** Everything else in Storage, including pieces with no season. */
  rest: T[];
};

export function bringBack<T extends Piece>(items: readonly T[], now: Half): BringBack<T> {
  const stored = items.filter((i) => i.status === 'storage');
  const fits = (i: T) => i.seasons.some((s) => HALF_SEASONS[now].includes(s));
  return { inSeason: stored.filter(fits), rest: stored.filter((i) => !fits(i)) };
}
