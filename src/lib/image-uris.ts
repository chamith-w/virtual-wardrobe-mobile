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
  const root = documentUri.endsWith('/') ? documentUri : `${documentUri}/`;
  if (uri.startsWith(root)) return uri;
  const path = STORED_IMAGE.exec(uri)?.[1];
  return path ? root + path : uri;
}
