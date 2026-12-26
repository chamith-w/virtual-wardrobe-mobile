import { SEED_WISHLIST, buildDemoPlan } from '@/db/seed/demo-plan';
import { piecesThatPair } from '@/features/suggestions/pairs';

import { boughtDraft, editWish, emptyWish, validateWish, wishFields, withPageDetails } from './draft';
import { cleanUrl, decodeEntities, parsePage, readPrice, safeRemoteUrl, siteName } from './link';

const emptyRow = {
  id: 'w',
  name: '',
  imageUri: null,
  url: null,
  price: null,
  currency: null,
  category: null,
  colors: [],
  notes: null,
  createdAt: new Date(0),
  updatedAt: new Date(0),
  deletedAt: null,
};

describe('links', () => {
  it('finds the address in what was pasted', () => {
    expect(cleanUrl('https://shop.com/coat?x=1')).toBe('https://shop.com/coat?x=1');
    expect(cleanUrl('Look at this! https://shop.com/coat.')).toBe('https://shop.com/coat');
    expect(cleanUrl(' shop.com/coat ')).toBe('https://shop.com/coat');
  });

  it('refuses anything that is not a web address', () => {
    for (const bad of [
      '',
      'a nice coat',
      'coat',
      'javascript:alert(1)',
      'file:///etc/passwd',
      'mailto:a@b.com',
      'http://',
    ])
      expect(cleanUrl(bad)).toBeNull();
  });

  it('names the shop', () => {
    expect(siteName('https://www.Shop.co.uk/coat')).toBe('shop.co.uk');
    expect(siteName('https://user:pw@shop.com:8080/x')).toBe('shop.com');
    expect(siteName(null)).toBeNull();
  });
});

describe('addresses safe to load', () => {
  it('upgrades to https and resolves relative ones', () => {
    expect(safeRemoteUrl('http://shop.com/a.jpg')).toBe('https://shop.com/a.jpg');
    expect(safeRemoteUrl('/a.jpg', 'https://shop.com/p/coat')).toBe('https://shop.com/a.jpg');
    expect(safeRemoteUrl('//cdn.shop.com/a.jpg', 'https://shop.com/')).toBe('https://cdn.shop.com/a.jpg');
    expect(safeRemoteUrl('https://10.shop.com/a.jpg')).toBe('https://10.shop.com/a.jpg');
  });

  it.each([
    'http://127.0.0.1/',
    'http://192.168.1.1/reboot',
    'https://10.0.0.8/a.jpg',
    'http://169.254.169.254/latest',
    'http://2130706433/',
    'http://0x7f.1/',
    'http://[::1]/',
    'http://localhost:8081/',
    'http://localhost./',
    'http://printer.local/',
    'http://nas.lan/a.jpg',
    'http://router/',
    'file:///etc/passwd',
    'data:image/png;base64,AA',
    'ftp://shop.com/a.jpg',
    'nonsense',
  ])('refuses %s', (bad) => expect(safeRemoteUrl(bad)).toBeNull());
});

describe('prices', () => {
  it.each([
    ['1,299.50', 1299.5],
    ['1.299,50', 1299.5],
    ['1,299', 1299],
    ['$140', 140],
    [89.9, 89.9],
    ['0', null],
    ['free', null],
    [undefined, null],
  ])('reads %p', (raw, want) => expect(readPrice(raw)).toBe(want));
});

describe('shop pages', () => {
  const url = 'https://www.acme.com/p/trench';

  it('reads Open Graph and product tags in either attribute order', () => {
    const html = `<head><title>x</title>
      <meta property="og:title" content="Cream trench &amp; belt | ACME">
      <meta content='/img/trench.jpg' property='og:image' />
      <meta property="product:price:amount" content="280.00"><meta property="product:price:currency" content="eur">`;
    expect(parsePage(html, url)).toEqual({
      title: 'Cream trench & belt',
      imageUrl: 'https://www.acme.com/img/trench.jpg',
      price: 280,
      currency: 'EUR',
    });
  });

  it('prefers JSON-LD product data, nested or not, and survives broken blocks', () => {
    const html = `<script type="application/ld+json">{oops</script>
      <script type="application/ld+json">{"@graph":[{"@type":"WebPage"},{"@type":["Product"],"name":"Silk scarf",
      "image":["https://cdn.acme.com/s.jpg"],"offers":[{"price":"65","priceCurrency":"USD"}]}]}</script>`;
    expect(parsePage(html, url)).toEqual({
      title: 'Silk scarf',
      imageUrl: 'https://cdn.acme.com/s.jpg',
      price: 65,
      currency: 'USD',
    });
  });

  it('falls back to the page title and never returns a non-web image', () => {
    const html = `<title>Wide-leg trousers – Other Shop</title><meta property="og:image" content="data:image/png;base64,AA">`;
    expect(parsePage(html, url)).toEqual({
      title: 'Wide-leg trousers – Other Shop',
      imageUrl: null,
      price: null,
      currency: null,
    });
    expect(parsePage('', url)).toEqual({ title: null, imageUrl: null, price: null, currency: null });
  });

  it('never offers a picture on the local network', () => {
    const html = `<meta property="og:title" content="Coat"><meta property="og:image" content="http://192.168.1.1/a.jpg">`;
    expect(parsePage(html, url)).toMatchObject({ title: 'Coat', imageUrl: null });
  });

  it('reads tags whatever their case, and ignores look-alikes', () => {
    const html = `<META PROPERTY="og:title" CONTENT="Coat"><meta data-name="price" name="x" content="9">
      <SCRIPT type='Application/LD+JSON'>{"@type":"Product","name":"Wool coat"}</SCRIPT>`;
    expect(parsePage(html, url)).toMatchObject({ title: 'Wool coat', price: null });
  });

  // Matching each tag with one pattern took minutes on the worst of these.
  it.each([
    ['unclosed meta tags', '<meta '],
    ['unclosed scripts', '<script type="application/ld+json">'],
    ['unclosed titles', '<title>'],
    ['one tag of unclosed quotes', '<meta ', 'property="'],
    ['one tag of letters', '<meta ', 'a-'],
    ['one tag of spaces', '<meta property', ' '],
  ])('stays quick on a page of %s', (_, start, filler = start) => {
    const page = `${(start + filler.repeat(1_500_000 / filler.length)).slice(0, 1_500_000)}>`;
    const began = performance.now();
    parsePage(page, url);
    expect(performance.now() - began).toBeLessThan(2000);
  });

  it('decodes entities and leaves unknown ones alone', () => {
    expect(decodeEntities('Zo&euml; &#39;s &#x2013; &lt;b&gt; &#99999999;')).toBe("Zo&euml; 's – <b> &#99999999;");
  });
});

describe('pairs with N pieces you own', () => {
  const plan = buildDemoPlan(new Date(2026, 9, 15));
  const wish = (slug: string) => {
    const w = SEED_WISHLIST.find((x) => x.slug === slug)!;
    return { category: w.category, colors: plan.wishlist.find((x) => x.slug === slug)!.colorsResolved };
  };

  it('counts pieces of the roles that complete it, in colours that work', () => {
    const paired = piecesThatPair(wish('wish-wide-leg-trousers'), plan.items);
    expect(paired.length).toBeGreaterThan(5);
    // Never other trousers, and never socks.
    expect(paired.some((i) => ['trousers', 'jeans', 'skirts', 'socks'].includes(i.category))).toBe(false);
  });

  it('has nothing to say without a colour', () => {
    expect(piecesThatPair({ category: 'coats', colors: [] }, plan.items)).toEqual([]);
  });
});

describe('the wish form', () => {
  const page = { title: 'Suede loafers | Shop', imageUrl: null, price: 129, currency: 'EUR' };
  const cream = { hex: '#F1E9DA', name: 'Cream' };

  it('names a wish after its colour and category until you type a name', () => {
    let d = emptyWish('USD', { category: 'coats', colors: [cream] });
    expect(d.name).toBe('Cream coat');
    d = editWish(d, { category: 'skirts' });
    expect(d.name).toBe('Cream skirt');
    d = editWish(editWish(d, { name: 'That skirt' }), { category: 'shoes' });
    expect(d.name).toBe('That skirt');
    expect(emptyWish('USD').name).toBe('');
  });

  it('takes what the page knows without overwriting what was typed', () => {
    const filled = withPageDetails(emptyWish('USD'), page);
    expect(filled).toMatchObject({ name: 'Suede loafers | Shop', price: '129', currency: 'EUR' });
    const typed = editWish(emptyWish('USD'), { name: 'Loafers', price: '99' });
    expect(withPageDetails(typed, page)).toMatchObject({ name: 'Loafers', price: '99', currency: 'USD' });
  });

  it('needs a name, a real price and a real address', () => {
    const bad = editWish(emptyWish('USD'), { price: 'cheap', url: 'not a link' });
    expect(Object.keys(validateWish(bad)).sort()).toEqual(['name', 'price', 'url']);
    expect(wishFields(bad)).toBeNull();
    const good = editWish(emptyWish('USD'), { name: ' Loafers ', url: 'shop.com/loafers', notes: '  ' });
    expect(wishFields(good)).toMatchObject({
      name: 'Loafers',
      url: 'https://shop.com/loafers',
      price: null,
      category: null,
      notes: null,
    });
  });

  it('becomes a piece bought this month, from that shop', () => {
    const wish = {
      ...emptyRow,
      name: 'Loafers',
      category: 'shoes' as const,
      colors: [cream],
      url: 'https://www.shop.com/loafers',
      price: 129,
      currency: 'EUR',
    };
    expect(boughtDraft(wish, 'USD', new Date(2026, 11, 27))).toMatchObject({
      name: 'Loafers',
      nameEdited: true,
      category: 'shoes',
      price: '129',
      currency: 'EUR',
      purchased: '2026-12',
      store: 'shop.com',
    });
  });
});
