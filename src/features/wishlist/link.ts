/**
 * Adding a wish by link: tidying what was pasted, and reading a shop page's
 * share tags (Open Graph, product meta, JSON-LD) for a title, a picture and a
 * price. Everything read is only a suggestion for the form. Pure — safe to
 * import from tests.
 */

/**
 * The web address in whatever was pasted ("Look! https://shop.com/coat?x=1"),
 * with https:// added when it's missing. Null when there isn't one; only
 * http(s) addresses count.
 */
export function cleanUrl(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  const found = /https?:\/\/[^\s<>"']+/i.exec(text)?.[0];
  if (!found && /^[a-z][a-z0-9+.-]*:/i.test(text) && !/^[a-z0-9.-]+:\d/i.test(text)) return null;
  const candidate = found ?? (/\s/.test(text) ? null : `https://${text}`);
  if (!candidate) return null;
  try {
    const url = new URL(candidate.replace(/[).,;!]+$/, ''));
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return /^[^.\s]+(\.[^.\s]+)+$/.test(url.hostname) ? url.toString() : null;
  } catch {
    return null;
  }
}

/** "shop.com" from "https://www.shop.com/coat". */
export function siteName(url: string | null | undefined): string | null {
  if (!url) return null;
  return /^https?:\/\/(?:[^/@]*@)?(?:www\.)?([^/:?#]+)/i.exec(url)?.[1]?.toLowerCase() ?? null;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    const key = name.toLowerCase();
    if (ENTITIES[key]) return ENTITIES[key];
    const code = key.startsWith('#x') ? parseInt(key.slice(2), 16) : key.startsWith('#') ? Number(key.slice(1)) : NaN;
    return Number.isInteger(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

export type PageDetails = {
  title: string | null;
  imageUrl: string | null;
  price: number | null;
  currency: string | null;
};

type Json = Record<string, unknown>;

/** `<meta property="og:title" content="…">` in either attribute order, first one wins. */
function metaTags(html: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attr = (name: string) =>
      new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i')
        .exec(tag)
        ?.slice(1)
        .find((x) => x !== undefined);
    const key = (attr('property') ?? attr('name') ?? attr('itemprop'))?.toLowerCase();
    const content = attr('content');
    if (key && content && !out.has(key)) out.set(key, decodeEntities(content).trim());
  }
  return out;
}

/** The first schema.org Product on the page, wherever it's nested. */
function findProduct(node: unknown, depth = 0): Json | null {
  if (depth > 6 || typeof node !== 'object' || node === null) return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = findProduct(child, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  const obj = node as Json;
  const type = obj['@type'];
  if (type === 'Product' || (Array.isArray(type) && type.includes('Product'))) return obj;
  return findProduct(obj['@graph'] ?? obj.mainEntity, depth + 1);
}

function jsonLdProduct(html: string): Json | null {
  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const hit = findProduct(JSON.parse(m[1] ?? ''));
      if (hit) return hit;
    } catch {
      // Malformed on the page; the meta tags may still do.
    }
  }
  return null;
}

/** 1299.5 from "1,299.50", "1.299,50" or 1299.5. Null for anything else. */
export function readPrice(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null;
  if (typeof value !== 'string') return null;
  let digits = value.replace(/[^\d.,]/g, '');
  const decimal = /[.,](\d{1,2})$/.exec(digits);
  digits = decimal
    ? `${digits.slice(0, decimal.index).replace(/[.,]/g, '')}.${decimal[1]}`
    : digits.replace(/[.,]/g, '');
  const n = Number(digits);
  return digits && Number.isFinite(n) && n > 0 ? n : null;
}

const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? decodeEntities(v).trim() : null);

function absolute(src: string | null, pageUrl: string): string | null {
  if (!src) return null;
  try {
    const url = new URL(src, pageUrl);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Drops the shop's name from "Cream trench | Shop" or "Cream trench – Shop". */
function withoutSite(title: string, site: string | null): string {
  const parts = title.split(/\s+[|–—·-]\s+/);
  if (parts.length < 2) return title;
  const last = parts[parts.length - 1]!.toLowerCase().replace(/[^a-z0-9]/g, '');
  const shop = (site ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return shop && last && (shop.startsWith(last) || last.startsWith(shop)) ? parts.slice(0, -1).join(' – ') : title;
}

export function parsePage(html: string, pageUrl: string): PageDetails {
  const meta = metaTags(html);
  const product = jsonLdProduct(html);
  const offers = product?.offers;
  const offer = ((Array.isArray(offers) ? offers[0] : offers) ?? {}) as Json;
  const image = Array.isArray(product?.image) ? product.image[0] : product?.image;
  const imageUrl = typeof image === 'object' && image !== null ? (image as Json).url : image;
  const docTitle = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];

  const title = text(product?.name) ?? meta.get('og:title') ?? meta.get('twitter:title') ?? text(docTitle);
  const site = meta.get('og:site_name') ?? siteName(pageUrl);
  const currency = (
    text(offer.priceCurrency) ??
    meta.get('product:price:currency') ??
    meta.get('og:price:currency') ??
    ''
  ).toUpperCase();

  return {
    title: title ? withoutSite(title.replace(/\s+/g, ' '), site).slice(0, 60).trim() : null,
    imageUrl: absolute(
      meta.get('og:image:secure_url') ?? meta.get('og:image') ?? text(imageUrl) ?? meta.get('twitter:image') ?? null,
      pageUrl,
    ),
    price:
      readPrice(offer.price ?? offer.lowPrice) ??
      readPrice(meta.get('product:price:amount') ?? meta.get('og:price:amount') ?? meta.get('price')),
    currency: /^[A-Z]{3}$/.test(currency) ? currency : null,
  };
}
