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

/** Names that only mean something on the network the phone is on. */
const LOCAL_NAME = /(?:^|\.)(?:localhost|local|internal|lan|home\.arpa)$/;
/** A host ending in a number is an IP address, however it's written (127.0.0.1, 0x7f.1, 2130706433). */
const IP_ADDRESS = /(?:^|\.)(?:\d+|0x[0-9a-f]*)$/;

/**
 * The https address to load for a link or a page's picture, or null if it
 * shouldn't be loaded: not a web address, an IP address, or a name on the
 * local network. A page chooses its own picture address, so without this it
 * could point the phone at the user's router. Relative ones resolve on `base`.
 */
export function safeRemoteUrl(raw: string, base?: string): string | null {
  try {
    const url = new URL(raw, base);
    if (url.protocol === 'http:') url.protocol = 'https:';
    if (url.protocol !== 'https:') return null;
    const host = url.hostname.toLowerCase().replace(/\.$/, '');
    if (!host.includes('.') || host.startsWith('[') || LOCAL_NAME.test(host) || IP_ADDRESS.test(host)) return null;
    return url.toString();
  } catch {
    return null;
  }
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

/**
 * Each `<name …>` in order: its attributes as written and, when `paired`, what
 * it encloses. Pages are untrusted, and a pattern like `<meta[^>]*>` takes
 * minutes on a big page of unclosed tags, so this only ever moves forward.
 */
function* elements(html: string, name: string, paired: boolean): Generator<{ attrs: string; inner: string }> {
  const open = new RegExp(`<${name}\\b`, 'gi');
  const close = new RegExp(`</${name}\\b`, 'gi');
  while (open.exec(html)) {
    const end = html.indexOf('>', open.lastIndex);
    if (end < 0) return;
    const attrs = html.slice(open.lastIndex, end);
    let inner = '';
    open.lastIndex = end + 1;
    if (paired) {
      close.lastIndex = end + 1;
      const closing = close.exec(html);
      if (!closing) return;
      inner = html.slice(end + 1, closing.index);
      open.lastIndex = close.lastIndex;
    }
    yield { attrs, inner };
  }
}

/** Quoted attributes by lower-case name, the first of each. Also one pass, for the same reason. */
function attributes(attrs: string): Map<string, string> {
  const out = new Map<string, string>();
  const start = /([a-z][a-z0-9:_-]{0,40})\s{0,8}=\s{0,8}(["'])/gi;
  for (let m = start.exec(attrs); m; m = start.exec(attrs)) {
    const end = attrs.indexOf(m[2]!, start.lastIndex);
    if (end < 0) break;
    const key = m[1]!.toLowerCase();
    if (!out.has(key)) out.set(key, attrs.slice(start.lastIndex, end));
    start.lastIndex = end + 1;
  }
  return out;
}

/** `<meta property="og:title" content="…">` in either attribute order, first one wins. */
function metaTags(html: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const { attrs } of elements(html, 'meta', false)) {
    const a = attributes(attrs);
    const key = (a.get('property') ?? a.get('name') ?? a.get('itemprop'))?.toLowerCase();
    const content = a.get('content');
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
  for (const { attrs, inner } of elements(html, 'script', true)) {
    if (attributes(attrs).get('type')?.trim().toLowerCase() !== 'application/ld+json') continue;
    try {
      const hit = findProduct(JSON.parse(inner));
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
  const docTitle = elements(html, 'title', true).next().value?.inner;

  const title = text(product?.name) ?? meta.get('og:title') ?? meta.get('twitter:title') ?? text(docTitle);
  const picture =
    meta.get('og:image:secure_url') ?? meta.get('og:image') ?? text(imageUrl) ?? meta.get('twitter:image');
  const site = meta.get('og:site_name') ?? siteName(pageUrl);
  const currency = (
    text(offer.priceCurrency) ??
    meta.get('product:price:currency') ??
    meta.get('og:price:currency') ??
    ''
  ).toUpperCase();

  return {
    title: title ? withoutSite(title.replace(/\s+/g, ' '), site).slice(0, 60).trim() : null,
    imageUrl: picture ? safeRemoteUrl(picture, pageUrl) : null,
    price:
      readPrice(offer.price ?? offer.lowPrice) ??
      readPrice(meta.get('product:price:amount') ?? meta.get('og:price:amount') ?? meta.get('price')),
    currency: /^[A-Z]{3}$/.test(currency) ? currency : null,
  };
}
