/**
 * Every number on the Me hub's Insights: colour shares, categories, wears,
 * cost per wear, how much of the closet gets worn, and spending by month.
 * Pure — safe to import from tests.
 */
import type { ItemColor } from '@/db/schema';
import {
  CATEGORY_GROUP,
  GROUP_LABEL,
  type Category,
  type CategoryGroup,
  type ItemStatus,
} from '@/features/items/catalog';
import { costPerWear } from '@/features/items/stats';
import { isNeutral } from '@/lib/color';
import { addDays, addMonths, daysBetween, toDayKey, type DayKey } from '@/lib/dates';

export type InsightItem = {
  id: string;
  name: string;
  category: Category;
  colors: ItemColor[];
  status: ItemStatus;
  statusChangedAt: Date | null;
  price: number | null;
  currency: string | null;
  purchaseDate: Date | null;
  createdAt: Date;
  wearCount: number;
  lastWornAt: Date | null;
};

/** The pieces worn on one logged day. */
export type InsightWearDay = { date: DayKey; itemIds: readonly string[] };

const live = <T extends Pick<InsightItem, 'status'>>(items: readonly T[]) =>
  items.filter((i) => i.status !== 'archived');

const percentOf = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

// ------------------------------------------------------------- palette --

/** The ring shows this many colours; the rest share one "Other" segment. */
export const PALETTE_SEGMENTS = 7;

export type PaletteShare = {
  /** The colour's name, or "Other". */
  name: string;
  /** Null for "Other", which is drawn in a neutral token. */
  hex: string | null;
  count: number;
  /** 0–1 of the pieces that have a colour. */
  share: number;
  /** How many colours are folded into "Other". */
  folded: number;
};

/** Pieces per main colour (the first one on each piece), most common first. */
export function colorCounts(items: readonly InsightItem[]): (ItemColor & { count: number })[] {
  const by = new Map<string, ItemColor & { count: number }>();
  for (const item of live(items)) {
    const main = item.colors[0];
    if (!main) continue;
    const key = main.name.trim().toLowerCase() || main.hex.toLowerCase();
    const found = by.get(key);
    if (found) found.count++;
    else by.set(key, { ...main, count: 1 });
  }
  return [...by.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** The ring's segments. A single leftover colour is shown as itself rather than as "Other". */
export function paletteShares(items: readonly InsightItem[], limit = PALETTE_SEGMENTS): PaletteShare[] {
  const counts = colorCounts(items);
  const total = counts.reduce((s, c) => s + c.count, 0);
  if (total === 0) return [];
  const shown = counts.length <= limit + 1 ? counts : counts.slice(0, limit);
  const rest = counts.slice(shown.length);
  const out: PaletteShare[] = shown.map((c) => ({
    name: c.name,
    hex: c.hex,
    count: c.count,
    share: c.count / total,
    folded: 0,
  }));
  if (rest.length > 0) {
    const count = rest.reduce((s, c) => s + c.count, 0);
    out.push({ name: 'Other', hex: null, count, share: count / total, folded: rest.length });
  }
  return out;
}

function list(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** "68% neutrals. Rust, olive and burgundy do the talking." Null with nothing to say. */
export function paletteSentence(items: readonly InsightItem[]): string | null {
  const counts = colorCounts(items);
  const total = counts.reduce((s, c) => s + c.count, 0);
  if (total === 0) return null;
  const neutral = counts.filter((c) => isNeutral(c)).reduce((s, c) => s + c.count, 0);
  const accents = counts.filter((c) => !isNeutral(c)).slice(0, 3);
  if (accents.length === 0) return 'All neutrals: everything goes with everything.';
  const names = list(accents.map((c) => c.name.toLowerCase()));
  const lead = names.charAt(0).toUpperCase() + names.slice(1);
  if (neutral === 0) return `No neutrals at all. ${lead} set the tone.`;
  return `${percentOf(neutral, total)}% neutrals. ${lead} ${accents.length === 1 ? 'does' : 'do'} the talking.`;
}

/**
 * The segment under a tap on the ring, or null for a tap on the hole or
 * outside it. `x`/`y` are measured from the centre; segments run clockwise
 * from twelve o'clock, turned by `rotation` degrees.
 */
export function segmentAt(
  x: number,
  y: number,
  shares: readonly { share: number }[],
  ring: { inner: number; outer: number },
  rotation = 0,
): number | null {
  const r = Math.hypot(x, y);
  if (r < ring.inner || r > ring.outer) return null;
  const clockwise = (Math.atan2(x, -y) * 180) / Math.PI - rotation;
  const at = (((clockwise % 360) + 360) % 360) / 360;
  let edge = 0;
  for (let i = 0; i < shares.length; i++) {
    edge += shares[i]!.share;
    if (at < edge) return i;
  }
  return shares.length > 0 ? shares.length - 1 : null;
}

/** How far to turn the ring (degrees) so segment `index` is centred at the top. */
export function rotationFor(shares: readonly { share: number }[], index: number): number {
  const before = shares.slice(0, index).reduce((s, x) => s + x.share, 0);
  const middle = before + (shares[index]?.share ?? 0) / 2;
  return -middle * 360;
}

/** The nearest equivalent of `target` to `from`, so the ring takes the short way round. */
export function shortestTurn(from: number, target: number): number {
  const delta = (((target - from) % 360) + 540) % 360;
  return from + delta - 180;
}

// ---------------------------------------------------------- categories --

export type CategoryShare = { group: CategoryGroup; label: string; count: number; share: number };

/** Pieces per category group, biggest first; empty groups are left out. */
export function categoryBreakdown(items: readonly InsightItem[]): CategoryShare[] {
  const owned = live(items);
  const by = new Map<CategoryGroup, number>();
  for (const item of owned) {
    const group = CATEGORY_GROUP[item.category];
    by.set(group, (by.get(group) ?? 0) + 1);
  }
  return [...by]
    .map(([group, count]) => ({ group, label: GROUP_LABEL[group], count, share: count / owned.length }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

// --------------------------------------------------------------- wears --

/** A piece needs this long in the closet before "least worn" can hold it against it. */
export const SETTLING_DAYS = 30;

export function mostWorn<T extends InsightItem>(items: readonly T[], limit = 3): T[] {
  return live(items)
    .filter((i) => i.wearCount > 0)
    .sort((a, b) => b.wearCount - a.wearCount || a.name.localeCompare(b.name))
    .slice(0, limit);
}

/**
 * Fewest wears first; among equals, the one idle longest. New arrivals are
 * left out while there are enough others to show.
 */
export function leastWorn<T extends InsightItem>(items: readonly T[], now: Date, limit = 3): T[] {
  const owned = live(items);
  const settled = owned.filter((i) => daysBetween(i.createdAt, now) >= SETTLING_DAYS);
  const pool = settled.length >= limit ? settled : owned;
  const since = (i: InsightItem) => (i.lastWornAt ?? i.createdAt).getTime();
  return [...pool].sort((a, b) => a.wearCount - b.wearCount || since(a) - since(b)).slice(0, limit);
}

export type ValuePick<T> = { item: T; perWear: number };

/** Lowest price ÷ wears among pieces worn at least once, in one currency. */
export function bestCostPerWear<T extends InsightItem>(
  items: readonly T[],
  currency: string,
  limit = 3,
): ValuePick<T>[] {
  return live(items)
    .filter((i) => (i.price ?? 0) > 0 && i.wearCount > 0 && (i.currency ?? currency) === currency)
    .map((item) => ({ item, perWear: costPerWear(item.price, item.wearCount) ?? Infinity }))
    .sort((a, b) => a.perWear - b.perWear || b.item.wearCount - a.item.wearCount)
    .slice(0, limit);
}

export type WornShare = {
  worn: number;
  total: number;
  percent: number;
  /** The same for the window before this one; null when there was nothing logged then. */
  previousPercent: number | null;
};

/** Whether a piece was in the closet on `day`: added by then, and not yet archived. */
function ownedOn(item: InsightItem, day: Date): boolean {
  if (daysBetween(item.createdAt, day) < 0) return false;
  if (item.status !== 'archived') return true;
  return item.statusChangedAt !== null && daysBetween(day, item.statusChangedAt) > 0;
}

/**
 * How much of the closet was worn in the last `days` days, today included.
 * The comparison counts the pieces owned at the time.
 */
export function wornShare(
  items: readonly InsightItem[],
  wear: readonly InsightWearDay[],
  now: Date,
  days: number,
): WornShare {
  const windowOf = (end: Date) => {
    const from = toDayKey(addDays(end, -(days - 1)));
    const to = toDayKey(end);
    const logs = wear.filter((w) => w.date >= from && w.date <= to);
    const ids = new Set(logs.flatMap((w) => w.itemIds));
    const owned = items.filter((i) => ownedOn(i, end));
    const worn = owned.filter((i) => ids.has(i.id)).length;
    return { logged: logs.length > 0, worn, total: owned.length };
  };
  const current = windowOf(now);
  const before = windowOf(addDays(now, -days));
  return {
    worn: current.worn,
    total: current.total,
    percent: percentOf(current.worn, current.total),
    previousPercent: before.logged && before.total > 0 ? percentOf(before.worn, before.total) : null,
  };
}

/** "Up from 38% the 30 days before", "Same as…", or null with nothing to compare. */
export function wornTrend(share: WornShare, days: number): string | null {
  if (share.previousPercent === null) return null;
  const before = `the ${days} days before`;
  if (share.percent === share.previousPercent) return `same as ${before}`;
  return `${share.percent > share.previousPercent ? 'up' : 'down'} from ${share.previousPercent}% ${before}`;
}

// ------------------------------------------------------------ spending --

export const SPENDING_MONTHS = 6;

/** The currency to add things up in: the preferred one if anything is priced in it, else the most common. */
export function mainCurrency(items: readonly InsightItem[], preferred: string): string {
  const by = new Map<string, number>();
  for (const i of items) {
    if ((i.price ?? 0) <= 0) continue;
    const c = i.currency ?? preferred;
    by.set(c, (by.get(c) ?? 0) + 1);
  }
  if (by.size === 0 || by.has(preferred)) return preferred;
  return [...by].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]![0];
}

export type MonthSpend = {
  /** "2026-10" */
  key: string;
  /** The first of the month. */
  month: Date;
  total: number;
  pieces: number;
};

export type Spending = {
  months: MonthSpend[];
  total: number;
  /** Pieces bought in the period but priced in another currency, so not in the sums. */
  otherCurrency: number;
};

const monthKey = (d: Date) => toDayKey(d).slice(0, 7);

/**
 * What was spent in each of the last `count` months, by purchase date, in one
 * currency. Pieces that have since left the closet still cost what they cost.
 */
export function spendingByMonth(
  items: readonly InsightItem[],
  now: Date,
  currency: string,
  count = SPENDING_MONTHS,
): Spending {
  const months: MonthSpend[] = Array.from({ length: count }, (_, i) => {
    const month = addMonths(now, i - count + 1);
    return { key: monthKey(month), month, total: 0, pieces: 0 };
  });
  let otherCurrency = 0;
  for (const item of items) {
    if (!item.purchaseDate || (item.price ?? 0) <= 0) continue;
    const slot = months.find((m) => m.key === monthKey(item.purchaseDate!));
    if (!slot) continue;
    if ((item.currency ?? currency) !== currency) {
      otherCurrency++;
      continue;
    }
    slot.total += item.price!;
    slot.pieces++;
  }
  return { months, total: months.reduce((s, m) => s + m.total, 0), otherCurrency };
}

/** The month to open on: the latest one with anything bought, else this month. */
export function defaultMonth(spending: Spending): number {
  for (let i = spending.months.length - 1; i >= 0; i--) if (spending.months[i]!.total > 0) return i;
  return spending.months.length - 1;
}
