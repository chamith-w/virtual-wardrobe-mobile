/**
 * "Goes with N pieces": how many of a set a piece can be worn with, by the
 * engine's colour harmony, the roles that complete each other, and a shared
 * season. Used by packing suggestions and the wishlist. Pure — safe to import
 * from tests.
 */
import type { ItemColor } from '@/db/schema';
import { CATEGORY_ROLE, type Category, type Season } from '@/features/items/catalog';

import { SUGGESTION_CONFIG, type SuggestionConfig } from './config';
import { colorHarmony } from './harmony';
import { PAIRS_WITH } from './matches';

export type Pairable = { category: Category; colors: ItemColor[]; seasons?: readonly Season[] };

/** Pieces tagged for no season fit any. */
function shareSeason(a: Pairable, b: Pairable): boolean {
  const [x, y] = [a.seasons ?? [], b.seasons ?? []];
  return x.length === 0 || y.length === 0 || x.some((s) => y.includes(s));
}

export function pairsWell(a: Pairable, b: Pairable, config: SuggestionConfig = SUGGESTION_CONFIG): boolean {
  if (!PAIRS_WITH[CATEGORY_ROLE[a.category]].includes(CATEGORY_ROLE[b.category])) return false;
  if (!a.colors[0] || !b.colors[0] || !shareSeason(a, b)) return false;
  return colorHarmony(a.colors[0], b.colors[0], config).score >= config.pairs.minHarmony;
}

export function piecesThatPair<T extends Pairable>(piece: Pairable, others: readonly T[]): T[] {
  return others.filter((o) => pairsWell(piece, o));
}
