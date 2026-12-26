import { count, isNull } from 'drizzle-orm';

import { db } from '@/db/client';
import migrations from '@/db/migrations/migrations';
import { items, outfits, trips, wardrobes, wearLogs, wishlist } from '@/db/schema';

import type { BackupCounts } from './manifest';

/** The database version this app writes: how many migrations it knows. */
export const SCHEMA_VERSION = migrations.journal.entries.length;

/** What's in a database, for the manifest and to check an import against it. */
export function countRows(source: Pick<typeof db, 'select'>): Omit<BackupCounts, 'images'> {
  const of = (
    table: typeof items | typeof outfits | typeof wearLogs | typeof trips | typeof wishlist | typeof wardrobes,
  ) => source.select({ n: count() }).from(table).where(isNull(table.deletedAt)).get()?.n ?? 0;
  return {
    wardrobes: of(wardrobes),
    items: of(items),
    outfits: of(outfits),
    wearLogs: of(wearLogs),
    trips: of(trips),
    wishlist: of(wishlist),
  };
}
