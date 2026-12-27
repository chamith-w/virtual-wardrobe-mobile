/**
 * Declutter: which pieces come up, what a swipe decides, and the running
 * tally. Pure — safe to import from tests.
 */
import type { ArchiveReason, ItemStatus } from '@/features/items/catalog';
import { addDays, daysBetween, startOfDay } from '@/lib/dates';

/** Unworn this long, a piece counts as forgotten. */
export const FORGOTTEN_DAYS = 90;
/** "Keep" leaves a piece alone for this long. */
export const SNOOZE_DAYS = 90;
/** Cards dealt at a time: a round you can finish in a minute. */
export const ROUND_SIZE = 10;

export type ForgettableItem = {
  status: ItemStatus;
  lastWornAt: Date | null;
  createdAt: Date;
  snoozedUntil: Date | null;
};

/** Days since it was last worn, or since it was added if it never was. */
export function idleDays(item: Pick<ForgettableItem, 'lastWornAt' | 'createdAt'>, now: Date): number {
  return daysBetween(item.lastWornAt ?? item.createdAt, now);
}

/**
 * Hanging in the wardrobe, unworn for 90+ days (or never worn and added more
 * than 90 days ago), and not kept in the last 90. Pieces that are lent, in the
 * wash or in storage have a reason to be unworn, so they don't come up.
 */
export function isForgotten(item: ForgettableItem, now: Date): boolean {
  if (item.status !== 'in_wardrobe') return false;
  if (item.snoozedUntil && item.snoozedUntil > now) return false;
  const idle = idleDays(item, now);
  return item.lastWornAt ? idle >= FORGOTTEN_DAYS : idle > FORGOTTEN_DAYS;
}

/** The deck: the longest-forgotten pieces first. */
export function declutterQueue<T extends ForgettableItem>(items: readonly T[], now: Date): T[] {
  return items.filter((i) => isForgotten(i, now)).sort((a, b) => idleDays(b, now) - idleDays(a, now));
}

/** When a kept piece may come up again: the start of the day, 90 days on. */
export function snoozeUntil(now: Date): Date {
  return startOfDay(addDays(now, SNOOZE_DAYS));
}

export type Decision = 'keep' | 'donate' | 'sell' | 'later';

/** Donate and Sell archive the piece; Keep and Later leave it where it is. */
export const DECISION_REASON: Partial<Record<Decision, ArchiveReason>> = { donate: 'donated', sell: 'sold' };

/** Past these distances (pt), letting go decides. */
export const SWIPE_X = 100;
export const SWIPE_Y = 110;
/** How far ahead a flick is read: its speed (pt/s) × this many seconds. */
const FLICK_SECONDS = 0.12;

/** What a drag means where it is now: right Keep, left Donate, up Sell, down Later. */
export function swipeDecision(dx: number, dy: number, vx = 0, vy = 0): Decision | null {
  'worklet';
  const x = dx + vx * FLICK_SECONDS;
  const y = dy + vy * FLICK_SECONDS;
  if (Math.abs(x) >= Math.abs(y)) {
    if (x > SWIPE_X) return 'keep';
    return x < -SWIPE_X ? 'donate' : null;
  }
  if (y < -SWIPE_Y) return 'sell';
  return y > SWIPE_Y ? 'later' : null;
}

export type Made = { id: string; decision: Decision };
export type Round = { ids: readonly string[]; made: readonly Made[] };

export const startRound = (ids: readonly string[]): Round => ({ ids: ids.slice(0, ROUND_SIZE), made: [] });

/** The card on top, or null when the round is done. */
export const currentId = (round: Round): string | null => round.ids[round.made.length] ?? null;

/** Decides the top card. A second tap for a card that has already gone is ignored. */
export function decide(round: Round, id: string, decision: Decision): Round {
  return currentId(round) === id ? { ...round, made: [...round.made, { id, decision }] } : round;
}

export function undoLast(round: Round): { round: Round; undone: Made | null } {
  const undone = round.made[round.made.length - 1] ?? null;
  return { round: undone ? { ...round, made: round.made.slice(0, -1) } : round, undone };
}

export function tally(round: Round): Record<Decision, number> {
  const out: Record<Decision, number> = { keep: 0, donate: 0, sell: 0, later: 0 };
  for (const m of round.made) out[m.decision]++;
  return out;
}

const NUMBERS = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];

/** "Six decisions, two fewer pieces to look past." */
export function summaryLine(round: Round): string {
  const t = tally(round);
  const made = round.made.length;
  const leaving = t.donate + t.sell;
  const decisions = `${NUMBERS[made] ?? made} ${made === 1 ? 'decision' : 'decisions'}`;
  if (leaving === 0) return `${decisions}, and everything stays.`;
  return `${decisions}, ${(NUMBERS[leaving] ?? String(leaving)).toLowerCase()} fewer ${leaving === 1 ? 'piece' : 'pieces'} to look past.`;
}
