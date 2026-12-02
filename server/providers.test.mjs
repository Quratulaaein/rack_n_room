import test from 'node:test';
import assert from 'node:assert/strict';
import { discoverProducts, sellerOffers, geocodePin } from './providers.mjs';

function fixture(body, inspect = () => {}) {
  return {
    apiKey: 'test-only',
    async fetchImpl(url, options) {
      inspect(new URL(url), options);
      return Response.json(body);
    }
  };
}

const seller = {
  name: 'Example store', link: 'https://shop.example/item/456',
  price: '₹1,23,456.78', extracted_price: 123456.78, shipping: '+ ₹40.00',
  total: '₹1,23,496.78', details_and_offers: ['In stock online']
};

test('India search returns selectable unique matches and validates display links', async () => {
  const row = { title: 'A mouse', product_id: 'id', immersive_product_page_token: 'opaque+token/=',
    product_link: 'https://www.google.co.in/search?q=mouse', thumbnail: 'https://cdn.example/mouse.png' };
  const options = fixture({ shopping_results: [row, row, { title: 'No token', product_id: '555' },
    { title: 'B mouse', immersive_product_page_token: 'token2', product_link: 'javascript:void(0)' }] },
  (url, req) => {
    assert.equal(url.origin, 'https://serpapi.com');
    assert.equal(url.searchParams.get('engine'), 'google_shopping');
    assert.equal(url.searchParams.get('gl'), 'in');
    assert.equal(url.searchParams.get('hl'), 'en');
    assert.equal(url.searchParams.get('q'), 'mouse');
    assert.equal(req.redirect, 'error');
  });
  assert.deepEqual(await discoverProducts('mouse', options), [
    { title: row.title, token: row.immersive_product_page_token, link: row.product_link, thumbnail: row.thumbnail },
    { title: 'B mouse', token: 'token2', link: null, thumbnail: null }
  ]);
});

test('single-detail call maps INR paise and only explicit stock labels', async () => {
  const rows = [seller, { ...seller, price: 'Rs. 1,199.9', shipping: 'Free', total: 'INR 1,199.90',
    details_and_offers: ['Out of stock online'] }];
  const result = await sellerOffers('a+b/=', fixture({ product_results: { title: 'Product', stores: rows } }, url => {
    assert.equal(url.searchParams.get('engine'), 'google_immersive_product');
    assert.equal(url.searchParams.get('page_token'), 'a+b/=');
  }));
  assert.equal(result.title, 'Product');
  assert.ok(Number.isFinite(Date.parse(result.checkedAt)));
  assert.deepEqual(result.offers.map(({ pricePaise, shippingPaise, totalPaise, stock, url }) =>
    [pricePaise, shippingPaise, totalPaise, stock, url]), [
    [12345678, 4000, 12349678, 'available', seller.link],
    [119990, 0, 119990, 'unavailable', seller.link]
  ]);
});

test('keeps unknown fees and stock unknown; does not compute missing totals', async () => {
  const rows = [{ ...seller, shipping: undefined, total: undefined, details_and_offers: ['Delivery in 2 days'] },
    { ...seller, shipping: 'Free over ₹2,000', total: '$1700.00', details_and_offers: [] },
    { ...seller, shipping: '₹0', total: undefined }];
  const result = await sellerOffers('key', fixture({ product_results: { title: 'Item', stores: rows } }));
  assert.deepEqual(result.offers.map(({ shippingPaise, totalPaise, stock }) => [shippingPaise, totalPaise, stock]),
    [[null, null, 'unknown'], [null, null, 'unknown'], [0, null, 'available']]);
});

test('excludes foreign, ambiguous or installment offers and unsafe seller links', async () => {
  const bad = ['$99', 'US$10', 'R$19,00', 'PKR 600', 'LKR 799', '€99', '1234.00', '₹499–₹799',
    '₹2,0,1', '₹199/mo', '₹9999999999999999999'].map(price => ({ ...seller, price }));
  bad.push({ ...seller, monthly_payment_duration: 12 }, { ...seller, installments_description: 'per month' },
    { ...seller, down_payment: '₹0' }, { ...seller, link: 'javascript:alert(1)' }, { ...seller, link: null });
  const result = await sellerOffers('key', fixture({ product_results: { title: 'Test', stores: bad } }));
  assert.deepEqual(result.offers, []);
});

function location(code, country, patch = {}) {
  return {
    address_components: [{ types: ['country', 'political'], short_name: country },
      { types: ['postal_code'], short_name: code }],
    geometry: { location: { lat: 12.975, lng: 77.605 } },
    formatted_address: 'Bengaluru, Karnataka 560001, India', ...patch
  };
}

test('geocoding requires an exact PIN and country and valid coordinates', async () => {
  const results = [location('560001', 'IN', { partial_match: true }), location('560002', 'IN'),
    location('560001', 'US'), location('560001', 'IN', { geometry: { location: { lat: null, lng: 77 } } }),
    location('560001', 'IN')];
  const geo = await geocodePin('560001', fixture({ status: 'OK', results }, url => {
    assert.equal(url.origin, 'https://maps.googleapis.com');
    assert.equal(url.searchParams.get('components'), 'country:IN|postal_code:560001');
  }));
  assert.deepEqual(geo, { lat: 12.975, lng: 77.605, label: results.at(-1).formatted_address });
  await assert.rejects(geocodePin('560001', fixture({ status: 'OK', results: results.slice(0, -1) })), /No exact/);
});

test('empty results and malformed queries give useful outcomes', async () => {
  assert.deepEqual(await discoverProducts('cables', fixture({ shopping_results: [] })), []);
  await assert.rejects(discoverProducts('   ', {}), /product name/);
  await assert.rejects(sellerOffers('', {}), /Select a product/);
  await assert.rejects(geocodePin('999', {}), /six-digit/);
  await assert.rejects(geocodePin('560001', fixture({ status: 'ZERO_RESULTS', results: [] })), /No exact/);
  await assert.rejects(sellerOffers('t', fixture({})), /unavailable/);
});

test('unauthorized, timeout and provider errors omit keys and private details', async () => {
  for (const fetchImpl of [
    async () => Response.json({ error: 'key secret-example broke' }),
    async () => new Response('secret-example', { status: 429 }),
    async () => { throw new Error('https://example/?api_key=secret-example'); }
  ]) {
    await assert.rejects(discoverProducts('mouse', { apiKey: 'secret-example', fetchImpl }),
      { message: 'Provider request failed. Check the server key, quota and connectivity.' });
  }
  await assert.rejects(geocodePin('560001', fixture({ status: 'REQUEST_DENIED', error_message: 'secret-example' })),
    { message: 'PIN lookup failed. Check the geocoding key and quota.' });
  await assert.rejects(discoverProducts('mouse', { apiKey: '' }), /not configured/);
});
