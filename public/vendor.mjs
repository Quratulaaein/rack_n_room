import {normalizeAd} from './core.mjs';

const get = id => document.getElementById(id);
const form = get('offer-form');
const action = get('submit');
const product = get('product');
const storageKey = 'cartscout:vendor-demo:v1';
const formatPrice = new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2,
});
let serverPosting = false;
let ready = false;
let submitting = false;

function setDates() {
  const now = new Date();
  get('expires').min = now.toISOString().slice(0, 10);
  now.setUTCDate(now.getUTCDate() + 7);
  get('expires').value = now.toISOString().slice(0, 10);
}

function updatePreview() {
  get('preview-product').textContent = product.value ? product.selectedOptions[0].textContent : 'Choose a product';
  get('preview-shop').textContent = get('shop').value.trim() || 'Your shop name';
  get('preview-address').textContent = get('address').value.trim() || 'Pickup address';
  const price = get('price').valueAsNumber;
  get('preview-price').textContent = price > 0 && Number.isFinite(price) ? formatPrice.format(price) : '₹ —';
  const contact = get('phone').value.trim();
  get('preview-contact').textContent = contact && (get('whatsapp').checked ? 'Phone and WhatsApp · ' : 'Phone · ') + contact;
  get('preview-contact').hidden = !contact;
  const expiry = get('expires').value;
  get('preview-date').textContent = expiry && 'Valid through ' + expiry + ' (UTC)';
  get('preview-date').hidden = !expiry;
}

async function readJson(url) {
  const response = await fetch(url, {cache: 'no-store'});
  if (!response.ok) throw Error('Could not load ' + url);
  return response.json();
}

async function initialize() {
  const runtime = await readJson('./runtime.json');
  serverPosting = runtime.server === true && runtime.vendorEnabled === true;
  if (runtime.mode === 'live' && !serverPosting) {
    throw Error('To publish live pickup offers, the operator must set VENDOR_ADMIN_TOKEN in the server .env.');
  }
  const catalog = await readJson(runtime.server ? '/api/catalog' : './catalog.json');
  if (!Array.isArray(catalog.products) || catalog.products.length === 0) {
    throw Error('No products are available for a pickup listing yet.');
  }
  for (const item of catalog.products) {
    const option = document.createElement('option');
    option.value = item.id;
    option.textContent = [item.title, item.variant].filter(Boolean).join(' · ');
    product.append(option);
  }
  const requestedId = new URLSearchParams(location.search).get('product');
  if (catalog.products.some(item => item.id === requestedId)) product.value = requestedId;
  setDates();
  updatePreview();
  get('access').hidden = !serverPosting;
  get('token').required = serverPosting;
  get('token').disabled = !serverPosting;
  get('notice').textContent = serverPosting
    ? 'Published offers appear to shoppers near the pickup location. Use a public business number.'
    : 'Browser preview. Offers you save here appear in this browser only. Use sample or public business contact details.';
  action.textContent = serverPosting ? 'Publish local offer' : 'Save browser preview';
  get('offer-fields').disabled = false;
  get('shop-fields').disabled = false;
  ready = true;
  action.disabled = false;
}

function values() {
  return normalizeAd({
    productId: product.value,
    shop: get('shop').value,
    phone: get('phone').value,
    whatsapp: get('whatsapp').checked,
    address: get('address').value,
    lat: get('lat').valueAsNumber,
    lng: get('lng').valueAsNumber,
    pricePaise: Math.round(get('price').valueAsNumber * 100),
    expires: get('expires').value,
    sourceUrl: get('source').value.trim(),
  });
}

async function publish(ad) {
  const response = await fetch('/api/vendor-offers', {
    method: 'POST',
    headers: {'Content-Type': 'application/json', 'Authorization': 'Bearer ' + get('token').value.trim()},
    body: JSON.stringify(ad),
  });
  if (response.ok) return;
  const detail = await response.json().catch(() => null);
  const hint = response.status === 401 || response.status === 403
    ? 'Check your posting token and try again.' : 'The server could not save this offer. Please try again.';
  throw Error(typeof detail?.error === 'string' ? detail.error : hint);
}

async function saveBrowserOffer(ad) {
  const save = () => {
    let previous;
    try {
      previous = JSON.parse(localStorage.getItem(storageKey) || '[]');
      if (!Array.isArray(previous)) throw Error();
    } catch {
      throw Error('Saved offers could not be read. Check that browser storage is available.');
    }
    const id = typeof crypto.randomUUID === 'function' ? crypto.randomUUID()
      : Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
    previous.push({...ad, id, checkedAt: new Date().toISOString()});
    try {
      localStorage.setItem(storageKey, JSON.stringify(previous));
    } catch {
      throw Error('Your browser could not save this offer. Check available browser storage.');
    }
  };
  if (navigator.locks) await navigator.locks.request(storageKey, save);
  else save();
}

function showStatus(message, productId) {
  const status = get('status');
  status.classList.toggle('error', !productId);
  status.textContent = message;
  if (productId) {
    const link = document.createElement('a');
    link.href = './index.html?product=' + encodeURIComponent(productId);
    link.textContent = 'Compare this product';
    status.append(link);
  }
  status.hidden = false;
  status.focus();
}

form.addEventListener('input', updatePreview);
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!ready || submitting || !form.reportValidity()) return;
  submitting = true;
  action.disabled = true;
  try {
    const ad = values();
    if (serverPosting) await publish(ad);
    else await saveBrowserOffer(ad);
    form.reset();
    setDates();
    updatePreview();
    showStatus(serverPosting ? 'Your local offer was published.' : 'Offer saved in this browser only.', ad.productId);
  } catch (error) {
    showStatus(error.message || 'The offer could not be saved.');
  } finally {
    get('token').value = '';
    submitting = false;
    action.disabled = false;
  }
});

initialize().catch(error => {
  get('notice').textContent = 'The offer form could not load. ' + error.message + ' Refresh to try again.';
});
