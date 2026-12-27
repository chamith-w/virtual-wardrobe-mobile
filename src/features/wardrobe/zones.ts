/**
 * The zone layout editor's rules: names, new zones, and what a deleted zone
 * leaves behind. Pure — safe to import from tests.
 */
import type { Category, ZoneType } from '@/features/items/catalog';
import { zoneFor, type ZoneLite } from '@/features/items/placement';
import { cleanName } from '@/lib/text';

export const ZONE_NAME_MAX = 28;

export const ZONE_TYPE_LABEL: Record<ZoneType, string> = {
  rail: 'Rail',
  shelf: 'Shelf',
  drawer: 'Drawer',
  shoes: 'Shoe rack',
  accessories: 'Tray',
};

export const ZONE_TYPE_HINT: Record<ZoneType, string> = {
  rail: 'Hangs on hangers',
  shelf: 'Folded piles',
  drawer: 'Slides open',
  shoes: 'Pairs, side by side',
  accessories: 'Bags, belts, small things',
};

const ZONE_TYPE_PLURAL: Record<ZoneType, string> = {
  rail: 'rails',
  shelf: 'shelves',
  drawer: 'drawers',
  shoes: 'shoe racks',
  accessories: 'trays',
};

/** "Rail, 2 shelves, 3 drawers, shoe rack, tray", in the order they come. */
export function zonesLine(zones: readonly { type: ZoneType }[]): string {
  const counts = new Map<ZoneType, number>();
  for (const z of zones) counts.set(z.type, (counts.get(z.type) ?? 0) + 1);
  const parts = [...counts].map(([type, n]) =>
    n === 1 ? ZONE_TYPE_LABEL[type].toLowerCase() : `${n} ${ZONE_TYPE_PLURAL[type]}`,
  );
  const line = parts.join(', ');
  return line.charAt(0).toUpperCase() + line.slice(1);
}

type ZoneRow = ZoneLite & { name: string };

/** Why a zone's name can't be used in its wardrobe, or null when it can. */
export function zoneNameProblem(raw: string, zoneId: string | null, siblings: readonly ZoneRow[]): string | null {
  const name = cleanName(raw, ZONE_NAME_MAX);
  if (!name) return 'Give it a name';
  const taken = siblings.find((z) => z.id !== zoneId && z.name.toLowerCase() === name.toLowerCase());
  return taken ? `There’s already a ${taken.name}` : null;
}

/** "Drawer", then "Drawer 2"… for a new zone nobody has named yet. */
export function defaultZoneName(type: ZoneType, siblings: readonly { name: string }[]): string {
  const used = new Set(siblings.map((z) => z.name.toLowerCase()));
  const base = ZONE_TYPE_LABEL[type];
  if (!used.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) if (!used.has(`${base} ${n}`.toLowerCase())) return `${base} ${n}`;
}

export const nextSortOrder = (siblings: readonly { sortOrder: number }[]) =>
  siblings.reduce((max, z) => Math.max(max, z.sortOrder + 1), 0);

export type ZonePiece = { id: string; wardrobeId: string; category: Category };

/**
 * Deleting a zone: where each of its pieces goes, grouped by zone. They go to
 * another zone of the same kind if there is one, else wherever that category
 * hangs by default. Null when it's the wardrobe's last zone.
 */
export function planZoneDeletion(
  zone: ZoneLite,
  siblings: readonly ZoneLite[],
  pieces: readonly ZonePiece[],
): { zoneId: string; itemIds: string[] }[] | null {
  const rest = siblings.filter((z) => z.id !== zone.id && z.wardrobeId === zone.wardrobeId);
  if (rest.length === 0) return null;
  const groups = new Map<string, string[]>();
  for (const p of pieces) {
    const target = zoneFor(rest, zone.wardrobeId, p.category, zone.type);
    if (!target) continue;
    groups.set(target, [...(groups.get(target) ?? []), p.id]);
  }
  return [...groups].map(([zoneId, itemIds]) => ({ zoneId, itemIds }));
}
