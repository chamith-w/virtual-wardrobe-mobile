/**
 * Lend reminders as a group: pausing cancels every scheduled one but keeps
 * each piece's date, so resuming (or importing a backup) can schedule them
 * again.
 */
import { and, asc, eq, isNotNull, isNull } from 'drizzle-orm';

import { db } from '@/db/client';
import { useLiveData } from '@/db/live';
import { items } from '@/db/schema';
import { reminderContent, reminderId, REMINDER_PREFIX } from '@/features/items/reminders';
import { cancelLocalWithPrefix, scheduleLocal } from '@/lib/notifications';

const columns = {
  id: items.id,
  name: items.name,
  thumbUri: items.thumbUri,
  lentTo: items.lentTo,
  lentAt: items.lentAt,
  remindAt: items.remindAt,
};

const lentWithReminder = and(isNull(items.deletedAt), eq(items.status, 'lent'), isNotNull(items.remindAt));

/** Lent pieces with a reminder still to come, soonest first. */
export function useLendReminders(now: Date) {
  const { data } = useLiveData(
    () => db.select(columns).from(items).where(lentWithReminder).orderBy(asc(items.remindAt)),
    [items],
    [],
    [],
  );
  return data.filter((i) => i.remindAt !== null && i.remindAt > now);
}

/** Makes the scheduled lend reminders match the pieces, or clears them when paused. */
export async function syncLendReminders(enabled: boolean, now = new Date()) {
  await cancelLocalWithPrefix(REMINDER_PREFIX);
  if (!enabled) return;
  const lent = db.select(columns).from(items).where(lentWithReminder).all();
  for (const item of lent) {
    if (!item.remindAt || item.remindAt <= now) continue;
    await scheduleLocal(reminderId(item.id), item.remindAt, reminderContent(item, item.remindAt)).catch(() => {});
  }
}
