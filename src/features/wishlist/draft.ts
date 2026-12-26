/**
 * The wish form as data: defaults, what a shop page fills in, validation, and
 * the piece a wish becomes once it's bought. Pure — safe to import from tests.
 */
import type { ItemColor, WishlistEntry } from '@/db/schema';
import type { Category } from '@/features/items/catalog';
import {
  emptyDraft,
  monthKey,
  NAME_MAX,
  parsePrice,
  suggestName,
  type ItemDraft,
} from '@/features/items/details/draft';
import { cleanName } from '@/lib/text';

import { cleanUrl, siteName, type PageDetails } from './link';

export type WishDraft = {
  name: string;
  /** False while the name still follows the category and colour. */
  nameEdited: boolean;
  category: Category | null;
  colors: ItemColor[];
  url: string;
  /** As typed; parsed on save. */
  price: string;
  currency: string;
  notes: string;
};

export const NOTES_MAX = 400;

function named(d: WishDraft): WishDraft {
  if (d.nameEdited) return d;
  const known = d.category !== null || d.colors.length > 0;
  return { ...d, name: known ? suggestName({ ...d, subcategory: '', material: '' }) : '' };
}

export function emptyWish(currency: string, seed: { category?: Category | null; colors?: ItemColor[] } = {}) {
  return named({
    name: '',
    nameEdited: false,
    category: seed.category ?? null,
    colors: seed.colors ?? [],
    url: '',
    price: '',
    currency,
    notes: '',
  });
}

export function wishDraftOf(wish: WishlistEntry, currency: string): WishDraft {
  return {
    name: wish.name,
    nameEdited: true,
    category: wish.category,
    colors: wish.colors.map(({ hex, name }) => ({ hex, name })),
    url: wish.url ?? '',
    price: wish.price === null ? '' : String(wish.price),
    currency: wish.currency ?? currency,
    notes: wish.notes ?? '',
  };
}

export const editWish = (d: WishDraft, change: Partial<WishDraft>): WishDraft =>
  named({ ...d, ...change, ...(change.name !== undefined ? { nameEdited: true } : {}) });

/** Fills in what the page knew, never over something that was typed. */
export function withPageDetails(d: WishDraft, page: PageDetails): WishDraft {
  const title = page.title ? cleanName(page.title, NAME_MAX) : null;
  const priced = d.price.trim() === '' && page.price !== null;
  return {
    ...d,
    ...(title && !d.nameEdited ? { name: title, nameEdited: true } : {}),
    ...(priced ? { price: String(page.price), currency: page.currency ?? d.currency } : {}),
  };
}

export type WishErrors = Partial<Record<'name' | 'price' | 'url', string>>;

export function validateWish(d: WishDraft): WishErrors {
  const errors: WishErrors = {};
  if (!cleanName(d.name, NAME_MAX)) errors.name = 'Give it a name';
  const price = parsePrice(d.price);
  if (price !== null && (Number.isNaN(price) || price < 0)) errors.price = 'Use a number, like 49.90';
  if (d.url.trim() && !cleanUrl(d.url)) errors.url = 'That doesn’t look like a web address';
  return errors;
}

export type WishFields = {
  name: string;
  category: Category | null;
  colors: ItemColor[];
  url: string | null;
  price: number | null;
  currency: string;
  notes: string | null;
};

/** The columns for a valid wish, or null if it isn't valid yet. */
export function wishFields(d: WishDraft): WishFields | null {
  if (Object.keys(validateWish(d)).length > 0) return null;
  return {
    name: cleanName(d.name, NAME_MAX)!,
    category: d.category,
    colors: d.colors,
    url: cleanUrl(d.url),
    price: parsePrice(d.price),
    currency: d.currency,
    notes: d.notes.trim().slice(0, NOTES_MAX) || null,
  };
}

/** "I bought it": the details form for the new piece, filled from the wish. */
export function boughtDraft(wish: WishlistEntry, currency: string, now: Date): ItemDraft {
  return {
    ...emptyDraft(currency, { category: wish.category, colors: wish.colors }),
    name: wish.name,
    nameEdited: true,
    price: wish.price === null ? '' : String(wish.price),
    currency: wish.currency ?? currency,
    purchased: monthKey(now),
    store: siteName(wish.url) ?? '',
  };
}
