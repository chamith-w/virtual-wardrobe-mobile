/** Trips and their packing lists. */
import { and, eq, inArray, isNull } from 'drizzle-orm';

import { db } from '@/db/client';
import { tripItems, trips } from '@/db/schema';
import { newId } from '@/lib/ids';

import { clampQuantity, tripName, type PackLine, type TripDraft } from './list';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export function saveTrip(id: string | null, draft: TripDraft): string {
  const fields = { ...draft, name: tripName(draft), destination: draft.destination.trim() };
  if (id) {
    db.update(trips).set(fields).where(eq(trips.id, id)).run();
    return id;
  }
  const created = newId();
  db.insert(trips)
    .values({ id: created, ...fields })
    .run();
  return created;
}

/** Soft-deletes a trip and its list. */
export function deleteTrip(id: string) {
  const deletedAt = new Date();
  db.transaction((tx) => {
    tx.update(trips).set({ deletedAt }).where(eq(trips.id, id)).run();
    tx.update(tripItems)
      .set({ deletedAt })
      .where(and(eq(tripItems.tripId, id), isNull(tripItems.deletedAt)))
      .run();
  });
}

function liveRows(tx: Tx, tripId: string) {
  return tx
    .select({ id: tripItems.id, itemId: tripItems.itemId, outfitId: tripItems.outfitId })
    .from(tripItems)
    .where(and(eq(tripItems.tripId, tripId), isNull(tripItems.deletedAt)))
    .all();
}

/** Adds pieces and outfits that aren't on the list yet. Returns how many were new. */
export function addToTrip(tripId: string, add: { itemIds?: readonly string[]; outfitIds?: readonly string[] }): number {
  return db.transaction((tx) => {
    const rows = liveRows(tx, tripId);
    const itemIds = (add.itemIds ?? []).filter((id) => !rows.some((r) => r.itemId === id));
    const outfitIds = (add.outfitIds ?? []).filter((id) => !rows.some((r) => r.outfitId === id));
    const values = [
      ...itemIds.map((itemId) => ({ id: newId(), tripId, itemId })),
      ...outfitIds.map((outfitId) => ({ id: newId(), tripId, outfitId })),
    ];
    if (values.length > 0) tx.insert(tripItems).values(values).run();
    return values.length;
  });
}

type Line = Pick<PackLine, 'rowId' | 'quantity' | 'packed'> & { piece: { id: string } };

/** Changes one garment's line; one that only came with an outfit gets its own row to remember it. */
export function updateLine(tripId: string, line: Line, change: { packed?: boolean; quantity?: number }) {
  const packed = change.packed ?? line.packed;
  const quantity = clampQuantity(change.quantity ?? line.quantity);
  if (line.rowId) db.update(tripItems).set({ packed, quantity }).where(eq(tripItems.id, line.rowId)).run();
  else db.insert(tripItems).values({ id: newId(), tripId, itemId: line.piece.id, packed, quantity }).run();
}

/** Ticks everything on the list, or unticks it. */
export function setAllPacked(tripId: string, lines: readonly Line[], packed: boolean) {
  db.transaction((tx) => {
    const ids = lines.flatMap((l) => l.rowId ?? []);
    if (ids.length > 0) tx.update(tripItems).set({ packed }).where(inArray(tripItems.id, ids)).run();
    const implied = lines.filter((l) => !l.rowId);
    if (implied.length > 0)
      tx.insert(tripItems)
        .values(implied.map((l) => ({ id: newId(), tripId, itemId: l.piece.id, packed, quantity: l.quantity })))
        .run();
  });
}

/** Takes a piece off the list. If an outfit still needs it, its line stays with the outfit. */
export function removeLine(line: Line) {
  if (line.rowId) db.update(tripItems).set({ deletedAt: new Date() }).where(eq(tripItems.id, line.rowId)).run();
}

/** Takes an outfit off the list. Pieces added on their own, or ticked, stay. */
export function removeOutfitFromTrip(tripId: string, outfitId: string) {
  db.update(tripItems)
    .set({ deletedAt: new Date() })
    .where(and(eq(tripItems.tripId, tripId), eq(tripItems.outfitId, outfitId), isNull(tripItems.deletedAt)))
    .run();
}
