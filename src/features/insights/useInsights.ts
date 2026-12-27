import { and, eq, gte, isNull } from 'drizzle-orm';

import { db } from '@/db/client';
import { useLiveData } from '@/db/live';
import { items, wearLogItems, wearLogs } from '@/db/schema';
import { addDays, toDayKey, type DayKey } from '@/lib/dates';

import type { InsightItem, InsightWearDay } from './compute';

export type InsightPiece = InsightItem & { wardrobeId: string; thumbUri: string | null };

/** 90 days, and the 90 before them to compare with. */
const HISTORY_DAYS = 180;

const columns = {
  id: items.id,
  wardrobeId: items.wardrobeId,
  thumbUri: items.thumbUri,
  name: items.name,
  category: items.category,
  colors: items.colors,
  status: items.status,
  statusChangedAt: items.statusChangedAt,
  price: items.price,
  currency: items.currency,
  purchaseDate: items.purchaseDate,
  createdAt: items.createdAt,
  wearCount: items.wearCount,
  lastWornAt: items.lastWornAt,
};

/** Everything the insights are computed from. Archived pieces are included; the calculators know what to do with them. */
export function useInsights(now: Date) {
  const pieces = useLiveData<InsightPiece[]>(
    () => db.select(columns).from(items).where(isNull(items.deletedAt)),
    [items],
    [],
    [],
  );
  const from = toDayKey(addDays(now, -HISTORY_DAYS));
  const wear = useLiveData<InsightWearDay[]>(
    async () => {
      const rows = await db
        .select({ date: wearLogs.date, itemId: wearLogItems.itemId })
        .from(wearLogItems)
        .innerJoin(wearLogs, eq(wearLogs.id, wearLogItems.wearLogId))
        .where(and(isNull(wearLogs.deletedAt), isNull(wearLogItems.deletedAt), gte(wearLogs.date, from)));
      const byDay = new Map<DayKey, string[]>();
      for (const r of rows) byDay.set(r.date, [...(byDay.get(r.date) ?? []), r.itemId]);
      return [...byDay].map(([date, itemIds]) => ({ date, itemIds }));
    },
    [wearLogs, wearLogItems],
    [from],
    [],
  );
  return { items: pieces.data, wear: wear.data, loaded: pieces.loaded && wear.loaded };
}
