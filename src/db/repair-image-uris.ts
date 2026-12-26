import { eq, isNotNull } from 'drizzle-orm';
import { Paths } from 'expo-file-system';

import { rebaseImageUri } from '@/lib/image-uris';

import { db } from './client';
import { items, outfits, wearLogs, wishlist } from './schema';

/**
 * Re-points every stored image at the current documents directory (see
 * `rebaseImageUri`). Runs at launch, before any screen reads a URI, and writes
 * only rows whose path moved. `updatedAt` is kept: the piece itself didn't change.
 */
export function repairImageUris() {
  const root = Paths.document.uri;

  db.transaction((tx) => {
    const itemRows = tx
      .select({
        id: items.id,
        originalUri: items.originalUri,
        cutoutUri: items.cutoutUri,
        thumbUri: items.thumbUri,
        updatedAt: items.updatedAt,
      })
      .from(items)
      .all();
    for (const { id, updatedAt, ...row } of itemRows) {
      const originalUri = rebaseImageUri(row.originalUri, root);
      const cutoutUri = rebaseImageUri(row.cutoutUri, root);
      const thumbUri = rebaseImageUri(row.thumbUri, root);
      if (originalUri === row.originalUri && cutoutUri === row.cutoutUri && thumbUri === row.thumbUri) continue;
      tx.update(items).set({ originalUri, cutoutUri, thumbUri, updatedAt }).where(eq(items.id, id)).run();
    }

    const outfitRows = tx
      .select({ id: outfits.id, uri: outfits.snapshotUri, updatedAt: outfits.updatedAt })
      .from(outfits)
      .where(isNotNull(outfits.snapshotUri))
      .all();
    for (const { id, uri, updatedAt } of outfitRows) {
      const snapshotUri = rebaseImageUri(uri, root);
      if (snapshotUri !== uri) tx.update(outfits).set({ snapshotUri, updatedAt }).where(eq(outfits.id, id)).run();
    }

    const logRows = tx
      .select({ id: wearLogs.id, uri: wearLogs.photoUri, updatedAt: wearLogs.updatedAt })
      .from(wearLogs)
      .where(isNotNull(wearLogs.photoUri))
      .all();
    for (const { id, uri, updatedAt } of logRows) {
      const photoUri = rebaseImageUri(uri, root);
      if (photoUri !== uri) tx.update(wearLogs).set({ photoUri, updatedAt }).where(eq(wearLogs.id, id)).run();
    }

    const wishRows = tx
      .select({ id: wishlist.id, uri: wishlist.imageUri, updatedAt: wishlist.updatedAt })
      .from(wishlist)
      .where(isNotNull(wishlist.imageUri))
      .all();
    for (const { id, uri, updatedAt } of wishRows) {
      const imageUri = rebaseImageUri(uri, root);
      if (imageUri !== uri) tx.update(wishlist).set({ imageUri, updatedAt }).where(eq(wishlist.id, id)).run();
    }
  });
}
