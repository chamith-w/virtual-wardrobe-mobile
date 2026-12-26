import { File, type Directory } from 'expo-file-system';

import { db } from '@/db/client';
import type { Category } from '@/features/items/catalog';
import type { DraftFields } from '@/features/items/details/draft';
import { createItem, placementContext } from '@/features/items/mutations';
import { wardrobeForNewPiece, zoneFor } from '@/features/items/placement';
import { haptics } from '@/lib/haptics';
import { newId } from '@/lib/ids';
import { itemDir } from '@/lib/images';
import { useSession } from '@/store/session';

import type { SavedPiece } from './flow';
import { CUTOUT_SIDE, ITEM_IMAGE_FILES, THUMB_SIDE } from './images';
import { renderWebp } from './photo';
import type { Cutout, Photo } from './segmentation';

export type SaveInput = {
  /** The working photo (upright, ≤2048px JPEG); always kept as the original. */
  photo: Photo;
  cutout: Cutout | null;
  /** Use the photo as it is instead of the cutout. */
  keepOriginal: boolean;
  fields: DraftFields;
};

async function moveInto(uri: string, dest: File) {
  if (dest.exists) dest.delete();
  await new File(uri).move(dest);
}

export type PieceImages = { originalUri: string; cutoutUri: string; thumbUri: string };

/**
 * Writes a piece's images into `dir`: the original JPEG, a ~1200px cutout and
 * a ~400px thumb as WebP with alpha.
 */
export async function writePieceImages(
  dir: Directory,
  input: Pick<SaveInput, 'photo' | 'cutout' | 'keepOriginal'>,
): Promise<PieceImages> {
  const original = new File(dir, ITEM_IMAGE_FILES.original);
  if (original.exists) original.delete();
  await new File(input.photo.uri).copy(original);

  const source = input.keepOriginal || !input.cutout ? input.photo.uri : input.cutout.cutoutUri;
  const cutout = new File(dir, ITEM_IMAGE_FILES.cutout);
  const thumb = new File(dir, ITEM_IMAGE_FILES.thumb);
  await moveInto(await renderWebp(source, CUTOUT_SIDE, 0.9), cutout);
  await moveInto(await renderWebp(source, THUMB_SIDE, 0.86), thumb);
  return { originalUri: original.uri, cutoutUri: cutout.uri, thumbUri: thumb.uri };
}

/** Where a new piece hangs: its category's default zone in the wardrobe on show. */
export function spotForNewPiece(category: Category): { wardrobeId: string; zoneId: string | null } {
  const { wardrobes, zones } = placementContext(db);
  const wardrobe = wardrobeForNewPiece(wardrobes, useSession.getState().activeWardrobeId);
  if (!wardrobe) throw new Error('There is no wardrobe to hang it in');
  return { wardrobeId: wardrobe.id, zoneId: zoneFor(zones, wardrobe.id, category) };
}

/** Saves a new piece from the add flow: its images under documents/items/<id>/, then its row. */
export async function saveNewPiece(input: SaveInput): Promise<SavedPiece> {
  const spot = spotForNewPiece(input.fields.category);
  const id = newId();
  const dir = itemDir(id);
  try {
    const images = await writePieceImages(dir, input);
    createItem({ id, ...spot, ...input.fields, ...images, status: 'in_wardrobe' });
    haptics.itemAdded();
    return { id, name: input.fields.name, thumbUri: images.thumbUri, ...spot };
  } catch (error) {
    // Leave nothing half-saved behind.
    if (dir.exists) dir.delete();
    throw error;
  }
}
