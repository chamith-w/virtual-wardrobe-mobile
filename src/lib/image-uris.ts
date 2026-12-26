const withSlash = (uri: string) => (uri.endsWith('/') ? uri : `${uri}/`);

/** The image folders under documents/. */
export const IMAGE_FOLDERS = ['items', 'outfits', 'wishlist', 'logs'] as const;

/** One path segment we could have written: letters, digits, dots, dashes, underscores; never "." or "..". */
const SAFE_SEGMENT = /^(?!\.)[A-Za-z0-9._-]{1,128}$/;

/** Whether a path relative to documents/ is one of our images ("items/<id>/thumb.webp", "logs/<id>.jpg"). */
export function isImagePath(path: string): boolean {
  const segments = path.split('/');
  if (segments.length < 2 || segments.length > 3) return false;
  if (!IMAGE_FOLDERS.some((folder) => folder === segments[0])) return false;
  return segments.every((s) => SAFE_SEGMENT.test(s));
}

/** A stored image: anything under one of our image folders in a documents directory (iOS `Documents`, Android `files`). */
const STORED_IMAGE = /^file:\/\/.*\/(?:Documents|files)\/((?:items|wishlist|outfits|logs)\/.+)$/;

/**
 * Points a stored image URI at the current documents directory. iOS moves the
 * app to a new container path on a reinstall, some updates and a restore, so an
 * absolute URI saved earlier can name a folder that no longer exists even
 * though the file came along. URIs that aren't ours are returned unchanged.
 */
export function rebaseImageUri<T extends string | null>(uri: T, documentUri: string): T | string {
  if (!uri) return uri;
  const root = withSlash(documentUri);
  if (uri.startsWith(root)) return uri;
  const path = STORED_IMAGE.exec(uri)?.[1];
  return path ? root + path : uri;
}

/** Whether a URI is an image of ours in the current documents directory. */
export function isStoredImageUri(uri: string, documentUri: string): boolean {
  const root = withSlash(documentUri);
  return uri.startsWith(root) && isImagePath(uri.slice(root.length));
}

/**
 * For URIs from outside, such as an imported backup: re-pointed at the current
 * documents directory, or null if it isn't one of our images. A web address
 * would be loaded, and any other file could be deleted, as if it were a photo.
 */
export function ownImageUri(uri: string | null, documentUri: string): string | null {
  const moved = rebaseImageUri(uri, documentUri);
  return moved && isStoredImageUri(moved, documentUri) ? moved : null;
}
