/** Wishes: reading, saving, and turning one into a piece you own. */
import { and, desc, eq, isNull } from 'drizzle-orm';
import { Directory, File } from 'expo-file-system';

import { db } from '@/db/client';
import { useLiveData } from '@/db/live';
import { items, wishlist, type WishlistEntry } from '@/db/schema';
import { ITEM_IMAGE_FILES } from '@/features/add/images';
import { spotForNewPiece, writePieceImages, type SaveInput } from '@/features/add/save';
import type { DraftFields } from '@/features/items/details/draft';
import { haptics } from '@/lib/haptics';
import { newId } from '@/lib/ids';
import { itemDir, wishDir, wishlistRoot } from '@/lib/images';

import type { WishFields } from './draft';

export function useWishlist() {
  return useLiveData(
    () => db.select().from(wishlist).where(isNull(wishlist.deletedAt)).orderBy(desc(wishlist.createdAt)),
    [wishlist],
    [],
    [] as WishlistEntry[],
  );
}

export function useWish(id: string | null) {
  const { data, loaded } = useLiveData(
    () =>
      db
        .select()
        .from(wishlist)
        .where(and(eq(wishlist.id, id ?? ''), isNull(wishlist.deletedAt)))
        .limit(1),
    [wishlist],
    [id],
    [] as WishlistEntry[],
  );
  return { wish: data[0], loaded };
}

export type WishImage = Pick<SaveInput, 'photo' | 'cutout' | 'keepOriginal'>;

/** Saves a wish, with its picture if there is a new one. Returns its id. */
export async function saveWish(id: string | null, fields: WishFields, image: WishImage | null): Promise<string> {
  const wishId = id ?? newId();
  let imageUri: string | undefined;
  if (image) {
    // A fresh folder per picture: the old one may still be on screen, and images are cached by path.
    const dir = wishDir(newId());
    try {
      imageUri = (await writePieceImages(dir, image)).thumbUri;
    } catch (error) {
      if (dir.exists) dir.delete();
      throw error;
    }
  }
  if (id) {
    const before = db.select({ uri: wishlist.imageUri }).from(wishlist).where(eq(wishlist.id, id)).get();
    db.update(wishlist)
      .set({ ...fields, ...(imageUri ? { imageUri } : {}) })
      .where(eq(wishlist.id, id))
      .run();
    if (imageUri && before?.uri) deleteWishImages(before.uri);
  } else {
    db.insert(wishlist)
      .values({ id: wishId, ...fields, imageUri: imageUri ?? null })
      .run();
  }
  return wishId;
}

/** The folder a wish's pictures are in, or null for a demo wish's single file. */
function pictureFolder(imageUri: string): Directory | null {
  const dir = new File(imageUri).parentDirectory;
  const root = wishlistRoot().uri.replace(/\/$/, '');
  const at = dir.uri.replace(/\/$/, '');
  return at !== root && at.startsWith(`${root}/`) ? dir : null;
}

function deleteWishImages(imageUri: string) {
  try {
    const dir = pictureFolder(imageUri);
    if (dir?.exists) dir.delete();
    else if (!dir) {
      const file = new File(imageUri);
      if (file.exists) file.delete();
    }
  } catch {
    // Already gone.
  }
}

export function removeWish(id: string) {
  db.update(wishlist).set({ deletedAt: new Date() }).where(eq(wishlist.id, id)).run();
}

export function putWishBack(id: string) {
  db.update(wishlist).set({ deletedAt: null }).where(eq(wishlist.id, id)).run();
}

/** The largest picture there is of a wish: its cutout if it was photographed, else the thumb. */
export function wishPicture(imageUri: string | null): string | null {
  if (!imageUri) return null;
  const dir = pictureFolder(imageUri);
  const cutout = dir ? new File(dir, ITEM_IMAGE_FILES.cutout) : null;
  return cutout?.exists ? cutout.uri : imageUri;
}

/**
 * "I bought it": the wish becomes a piece in the wardrobe with the pictures it
 * already has, and leaves the list.
 */
export async function buyWish(wish: WishlistEntry, fields: DraftFields): Promise<string> {
  const spot = spotForNewPiece(fields.category);
  const id = newId();
  const dir = itemDir(id);
  try {
    const copy = async (from: File | null, name: string) => {
      if (!from?.exists) return null;
      const to = new File(dir, name);
      await from.copy(to);
      return to.uri;
    };
    const folder = wish.imageUri ? pictureFolder(wish.imageUri) : null;
    const thumb = wish.imageUri ? new File(wish.imageUri) : null;
    const cutout = folder ? new File(folder, ITEM_IMAGE_FILES.cutout) : null;
    const images = {
      originalUri: await copy(folder ? new File(folder, ITEM_IMAGE_FILES.original) : null, ITEM_IMAGE_FILES.original),
      cutoutUri: await copy(cutout?.exists ? cutout : thumb, ITEM_IMAGE_FILES.cutout),
      thumbUri: await copy(thumb, ITEM_IMAGE_FILES.thumb),
    };
    db.transaction((tx) => {
      tx.insert(items)
        .values({ id, ...spot, ...fields, ...images, status: 'in_wardrobe' })
        .run();
      tx.update(wishlist).set({ deletedAt: new Date() }).where(eq(wishlist.id, wish.id)).run();
    });
    haptics.itemAdded();
    return id;
  } catch (error) {
    if (dir.exists) dir.delete();
    throw error;
  }
}
