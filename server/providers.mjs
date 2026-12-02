const SHOPPING_API = 'https://serpapi.com/search.json';
const GEOCODING_API = 'https://maps.googleapis.com/maps/api/geocode/json';

function cleanText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function resultList(value) {
  return Array.isArray(value) ? value : [];
}

function publicLink(value) {
  try {
    const url = new URL(value);
    if (url.username || url.password || !['http:', 'https:'].includes(url.protocol)) return null;
    return url.href;
  } catch {
    return null;
  }
}

async function requestJson(endpoint, params, apiKey, fetchImpl) {
  if (!cleanText(apiKey)) throw new Error('Provider key is not configured.');
  const url = new URL(endpoint);
  url.search = new URLSearchParams(params).toString();
  try {
    const response = await fetchImpl(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(12000),
      redirect: 'error'
    });
    if (!response.ok) throw new Error();
    const body = await response.json();
    if (!body || typeof body !== 'object' || Array.isArray(body) || body.error) throw new Error();
    return body;
  } catch {
    // Provider messages and fetch exceptions can contain the request URL and key.
    throw new Error('Provider request failed. Check the server key, quota and connectivity.');
  }
}

export async function discoverProducts(query, { apiKey, fetchImpl = fetch } = {}) {
  const q = cleanText(query);
  if (!q || q.length > 240) throw new Error('Enter a product name or model of up to 240 characters.');
  const data = await requestJson(SHOPPING_API, {
    engine: 'google_shopping', q, gl: 'in', hl: 'en', google_domain: 'google.co.in', api_key: apiKey
  }, apiKey, fetchImpl);
  const products = [];
  const seen = new Set();
  for (const row of resultList(data.shopping_results)) {
    const token = cleanText(row?.immersive_product_page_token);
    const title = cleanText(row?.title);
    if (!title || !token || seen.has(token)) continue;
    seen.add(token);
    products.push({ title, token, link: publicLink(row.product_link), thumbnail: publicLink(row.thumbnail) });
  }
  return products;
}

// Ignore ranges, monthly amounts and numbers with no identifiable currency.
// Accept Indian or western grouping; build integer paise from decimal digits.
function parseInr(value) {
  const match = /^\+?\s*(?:₹|INR\.?|Rs\.?)\s*((?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3}))(?:\.(\d{1,2}))?$/i.exec(cleanText(value));
  if (!match) return null;
  const paise = Number(match[1].replaceAll(',', '') + (match[2] || '').padEnd(2, '0'));
  return Number.isSafeInteger(paise) ? paise : null;
}

function readStock(details) {
  const labels = resultList(details).map(value => cleanText(value).toLowerCase());
  if (labels.some(label => /^(?:out of stock|sold out|unavailable)(?: online)?$/.test(label))) {
    return 'unavailable';
  }
  return labels.some(label => /^in stock(?: online)?$/.test(label)) ? 'available' : 'unknown';
}

function readOffer(row) {
  const merchant = cleanText(row?.name);
  const url = publicLink(row?.link);
  const pricePaise = parseInr(row?.price);
  if (!merchant || !url || pricePaise === null) return null;
  if (row.monthly_payment_duration || row.installments_description || row.down_payment) return null;
  const fee = cleanText(row.shipping);
  const shippingPaise = /^free(?: (?:shipping|delivery))?$/i.test(fee) ? 0 : parseInr(fee);
  const totalPaise = parseInr(row.total);
  const note = totalPaise === null
    ? 'Listed item price. Confirm the final total at checkout.'
    : 'Provider-reported single-item total. Confirm delivery and fees for your PIN at checkout.';
  return {
    merchant, pricePaise, shippingPaise, totalPaise, url,
    stock: readStock(row.details_and_offers), note
  };
}

export async function sellerOffers(token, { apiKey, fetchImpl = fetch } = {}) {
  const pageToken = cleanText(token);
  if (!pageToken || pageToken.length > 32768) throw new Error('Select a product from the search results.');
  const data = await requestJson(SHOPPING_API, {
    engine: 'google_immersive_product', page_token: pageToken, more_stores: 'true', api_key: apiKey
  }, apiKey, fetchImpl);
  const product = data.product_results;
  if (!cleanText(product?.title)) throw new Error('Product details are unavailable. Search again.');
  return {
    title: cleanText(product.title),
    offers: resultList(product.stores).map(readOffer).filter(Boolean),
    checkedAt: new Date().toISOString()
  };
}

export async function geocodePin(pin, { apiKey, fetchImpl = fetch } = {}) {
  const code = cleanText(pin);
  if (!/^[1-9]\d{5}$/.test(code)) throw new Error('Enter a six-digit Indian PIN code.');
  const data = await requestJson(GEOCODING_API, {
    components: 'country:IN|postal_code:' + code, key: apiKey
  }, apiKey, fetchImpl);
  if (data.status !== 'OK' && data.status !== 'ZERO_RESULTS') {
    throw new Error('PIN lookup failed. Check the geocoding key and quota.');
  }
  for (const row of resultList(data.results)) {
    if (row?.partial_match) continue;
    const components = resultList(row?.address_components);
    const has = (type, name) => components.some(component =>
      resultList(component?.types).includes(type) && component.short_name === name
    );
    if (!has('country', 'IN') || !has('postal_code', code)) continue;
    const { lat, lng } = row?.geometry?.location || {};
    if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) continue;
    return { lat, lng, label: cleanText(row.formatted_address) || code + ', India' };
  }
  throw new Error('No exact Indian PIN match was found.');
}
