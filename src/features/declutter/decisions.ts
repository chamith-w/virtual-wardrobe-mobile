import { and, asc, eq, isNull } from 'drizzle-orm';

import { db } from '@/db/client';
import { items } from '@/db/schema';
import { useLiveData } from '@/db/live';
import {
  applyItemStatus,
  putBack,
  setSnoozedUntil,
  takeReceipt,
  type PlacementReceipt,
} from '@/features/items/mutations';
import { haptics } from '@/lib/haptics';

import { DECISION_REASON, declutterQueue, snoozeUntil, type Decision } from './queue';

const deckColumns = {
  id: items.id,
  name: items.name,
  category: items.category,
  subcategory: items.subcategory,
  brand: items.brand,
  colors: items.colors,
  price: items.price,
  currency: items.currency,
  thumbUri: items.thumbUri,
  cutoutUri: items.cutoutUri,
  status: items.status,
  wearCount: items.wearCount,
  lastWornAt: items.lastWornAt,
  createdAt: items.createdAt,
  snoozedUntil: items.snoozedUntil,
};

/** Every forgotten piece, longest first. */
export function useDeclutterQueue(now: Date) {
  const { data, loaded } = useLiveData(
    () =>
      db
        .select(deckColumns)
        .from(items)
        .where(and(isNull(items.deletedAt), eq(items.status, 'in_wardrobe')))
        .orderBy(asc(items.createdAt)),
    [items],
    [],
    [],
  );
  return { queue: declutterQueue(data, now), loaded };
}

export type DeckPiece = ReturnType<typeof useDeclutterQueue>['queue'][number];

/**
 * Carries out a decision: Donate and Sell archive the piece, Keep leaves it
 * alone for 90 days, Later changes nothing. The receipt undoes it exactly.
 */
export function applyDecision(itemId: string, decision: Decision, now = new Date()): PlacementReceipt {
  haptics.declutterSwipe();
  if (decision === 'later') return [];
  return db.transaction((tx) => {
    const receipt = takeReceipt(tx, [itemId]);
    const reason = DECISION_REASON[decision];
    if (reason) applyItemStatus(tx, itemId, 'archived', now, { archivedReason: reason });
    else setSnoozedUntil(tx, itemId, snoozeUntil(now));
    return receipt;
  });
}

export function undoDecision(receipt: PlacementReceipt) {
  if (receipt.length > 0) db.transaction((tx) => putBack(tx, receipt));
  haptics.statusChanged();
}
