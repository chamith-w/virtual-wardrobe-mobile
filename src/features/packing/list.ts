/**
 * A trip's packing list. Rows are single pieces or whole outfits; an outfit
 * stands for its pieces, so each garment appears once however many outfits
 * use it. Pure — safe to import from tests.
 */
import { CATEGORY_ROLE, type Category } from '@/features/items/catalog';
import { addDays, daysBetween, formatShortDay, fromDayKey, toDayKey, type DayKey } from '@/lib/dates';

export type TripRow = {
  id: string;
  itemId: string | null;
  outfitId: string | null;
  quantity: number;
  packed: boolean;
};

export type PackPiece = { id: string; category: Category };

/** One garment on the list. */
export type PackLine<P extends PackPiece = PackPiece> = {
  piece: P;
  /** Its own row, or null when it's only here because an outfit needs it. */
  rowId: string | null;
  quantity: number;
  packed: boolean;
  /** Outfits on the list that use it. */
  outfitIds: string[];
};

/**
 * The list, one line per garment, in the order they were added. A piece with
 * its own row follows that row; one that only comes with an outfit follows
 * the outfit's. Pieces that no longer exist drop out.
 */
export function packLines<P extends PackPiece>(
  rows: readonly TripRow[],
  pieces: ReadonlyMap<string, P>,
  outfitPieces: ReadonlyMap<string, readonly string[]>,
): PackLine<P>[] {
  const lines = new Map<string, PackLine<P>>();
  for (const row of rows) {
    const piece = row.itemId ? pieces.get(row.itemId) : undefined;
    // Two rows for one piece (shouldn't happen) read as the first.
    if (!piece || lines.has(piece.id)) continue;
    lines.set(piece.id, { piece, rowId: row.id, quantity: row.quantity, packed: row.packed, outfitIds: [] });
  }
  for (const row of rows) {
    if (!row.outfitId) continue;
    for (const itemId of outfitPieces.get(row.outfitId) ?? []) {
      const piece = pieces.get(itemId);
      if (!piece) continue;
      const line = lines.get(itemId);
      if (!line) {
        lines.set(itemId, { piece, rowId: null, quantity: 1, packed: row.packed, outfitIds: [row.outfitId] });
        continue;
      }
      if (!line.outfitIds.includes(row.outfitId)) line.outfitIds.push(row.outfitId);
      if (line.rowId === null && row.packed) line.packed = true;
    }
  }
  return [...lines.values()];
}

export type Progress = { total: number; packed: number };

/** Quantities count: two white tees are two things to pack. */
export function packProgress(lines: readonly Pick<PackLine, 'quantity' | 'packed'>[]): Progress {
  return lines.reduce((s, l) => ({ total: s.total + l.quantity, packed: s.packed + (l.packed ? l.quantity : 0) }), {
    total: 0,
    packed: 0,
  });
}

export const PACK_GROUPS = ['tops', 'bottoms', 'shoes', 'layers', 'accessories', 'basics'] as const;
export type PackGroup = (typeof PACK_GROUPS)[number];

export const PACK_GROUP_LABEL: Record<PackGroup, string> = {
  tops: 'Tops',
  bottoms: 'Bottoms & dresses',
  shoes: 'Shoes',
  layers: 'Layers',
  accessories: 'Accessories',
  basics: 'Underwear & activewear',
};

const GROUP_OF_ROLE: Record<(typeof CATEGORY_ROLE)[Category], PackGroup> = {
  top: 'tops',
  bottom: 'bottoms',
  one_piece: 'bottoms',
  layer: 'layers',
  shoes: 'shoes',
  accessory: 'accessories',
  basic: 'basics',
};

/** The list split into sections, empty ones left out. */
export function packSections<P extends PackPiece>(
  lines: readonly PackLine<P>[],
): { group: PackGroup; label: string; lines: PackLine<P>[]; progress: Progress }[] {
  return PACK_GROUPS.map((group) => {
    const own = lines.filter((l) => GROUP_OF_ROLE[CATEGORY_ROLE[l.piece.category]] === group);
    return { group, label: PACK_GROUP_LABEL[group], lines: own, progress: packProgress(own) };
  }).filter((s) => s.lines.length > 0);
}

export const QUANTITY_MAX = 20;
export const clampQuantity = (n: number) => Math.max(1, Math.min(QUANTITY_MAX, Math.round(n)));

// ---------------------------------------------------------------- dates --

type Dates = { startDate: DayKey; endDate: DayKey };

export const nightsOf = (trip: Dates) => Math.max(0, daysBetween(fromDayKey(trip.startDate), fromDayKey(trip.endDate)));

export function daysOf(trip: Dates): DayKey[] {
  const start = fromDayKey(trip.startDate);
  return Array.from({ length: nightsOf(trip) + 1 }, (_, i) => toDayKey(addDays(start, i)));
}

export const nightsLabel = (n: number) => (n === 0 ? 'Day trip' : `${n} ${n === 1 ? 'night' : 'nights'}`);

/** "16 Oct – 20 Oct · 4 nights" */
export function datesLine(trip: Dates, locale?: string): string {
  const [a, b] = [fromDayKey(trip.startDate), fromDayKey(trip.endDate)];
  const nights = nightsOf(trip);
  const days = nights === 0 ? formatShortDay(a, locale) : `${formatShortDay(a, locale)} – ${formatShortDay(b, locale)}`;
  return `${days} · ${nightsLabel(nights)}`;
}

/** "you leave in 11 days", "you leave tomorrow", "you're there now", "back 3 days ago". */
export function departureLine(trip: Dates, today: Date): string {
  const until = daysBetween(today, fromDayKey(trip.startDate));
  if (until > 1) return `you leave in ${until} days`;
  if (until === 1) return 'you leave tomorrow';
  if (until === 0) return 'you leave today';
  const since = daysBetween(fromDayKey(trip.endDate), today);
  if (since <= 0) return 'you’re there now';
  return since === 1 ? 'you got back yesterday' : `you got back ${since} days ago`;
}

export type TripDraft = {
  name: string;
  destination: string;
  latitude: number | null;
  longitude: number | null;
  startDate: DayKey;
  endDate: DayKey;
};

export const TRIP_NAME_MAX = 40;

/** Why a trip can't be saved, or null when it can. */
export function tripProblem(draft: TripDraft): string | null {
  if (!draft.destination.trim()) return 'Where are you going?';
  if (draft.endDate < draft.startDate) return 'You’re back before you’ve left';
  return null;
}

/** The trip's name: what was typed, else the city ("Lisbon" from "Lisbon, Portugal"). */
export function tripName(draft: Pick<TripDraft, 'name' | 'destination'>): string {
  const typed = draft.name.replace(/\s+/g, ' ').trim().slice(0, TRIP_NAME_MAX);
  return typed || (draft.destination.split(',')[0] ?? '').trim().slice(0, TRIP_NAME_MAX);
}
