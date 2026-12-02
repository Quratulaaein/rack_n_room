import { Buffer } from 'node:buffer';

const API = 'https://api.fashn.ai/v1';
const MIB = 1024 * 1024;
const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
const PENDING = new Set(['starting', 'in_queue', 'processing']);

function dimensions(bytes, mime) {
  if (mime === 'png') {
    if (bytes.length < 45 || !bytes.subarray(0, 8).equals(PNG) ||
        bytes.readUInt32BE(8) !== 13 || bytes.toString('latin1', 12, 16) !== 'IHDR' ||
        bytes.toString('latin1', bytes.length - 8, bytes.length - 4) !== 'IEND') return null;
    return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  }
  if (bytes.length < 12 || bytes.readUInt16BE(0) !== 0xffd8 ||
      bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) return null;
  let offset = 2;
  while (offset + 4 <= bytes.length && bytes[offset] === 0xff) {
    while (offset < bytes.length && bytes[offset] === 0xff) offset++;
    const tag = bytes[offset++];
    if (offset + 2 > bytes.length || tag === 0xda || tag === 0xd9) return null;
    const size = bytes.readUInt16BE(offset);
    if (size < 2 || offset + size > bytes.length) return null;
    if (SOF.has(tag) && size >= 8) return [bytes.readUInt16BE(offset + 5), bytes.readUInt16BE(offset + 3)];
    offset += size;
  }
  return null;
}

function validImage(data, maxBytes) {
  if (typeof data !== 'string' || data.length > 24 + 4 * Math.ceil(maxBytes / 3)) return false;
  const header = /^data:image\/(jpeg|png);base64,/.exec(data);
  if (!header) return false;
  const payload = data.slice(header[0].length);
  if (!payload || payload.length % 4 || payload.length > 4 * Math.ceil(maxBytes / 3)) return false;
  const bytes = Buffer.from(payload, 'base64');
  if (bytes.length >= maxBytes || bytes.toString('base64') !== payload) return false;
  const size = dimensions(bytes, header[1]);
  return !!size && size.every(n => n > 0 && n <= 4096) && size[0] * size[1] <= 8_000_000;
}

function validId(id) {
  return typeof id === 'string' && /^[a-z0-9][a-z0-9_-]{0,127}$/i.test(id);
}

// Bound the decoded HTTP body as it arrives, even without Content-Length.
async function readJson(response, maxBytes) {
  if (!response.body || Number(response.headers.get('content-length')) > maxBytes) throw new Error();
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.byteLength;
    if (length > maxBytes) throw new Error();
    chunks.push(chunk);
  }
  const body = JSON.parse(Buffer.concat(chunks, length).toString('utf8'));
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
  return body;
}

async function request(path, body, { apiKey, fetchImpl }, maxResponse) {
  if (typeof apiKey !== 'string' || !apiKey.trim() || /[\r\n]/.test(apiKey)) {
    throw new Error('FASHN key is missing or invalid.');
  }
  const headers = { Authorization: 'Bearer ' + apiKey.trim(), Accept: 'application/json' };
  if (body) headers['Content-Type'] = 'application/json';
  try {
    const response = await fetchImpl(API + path, {
      method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined,
      redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(20_000)
    });
    return { ok: response.ok, data: await readJson(response, maxResponse) };
  } catch {
    // Fetch errors and provider responses can contain credentials or image data.
    throw new Error('Could not reach the try-on provider or read its response.');
  }
}

export async function startTryOn({ person, garment, apiKey, fetchImpl = fetch } = {}) {
  if (!validImage(person, 2 * MIB) || !validImage(garment, 2 * MIB)) {
    throw new Error('Choose two resized JPEG or PNG photos under 2 MiB each.');
  }
  const { ok, data } = await request('/run', {
    model_name: 'tryon-v1.6',
    inputs: {
      model_image: person, garment_image: garment, category: 'tops', garment_photo_type: 'auto',
      mode: 'balanced', num_samples: 1, output_format: 'jpeg', return_base64: true
    }
  }, { apiKey, fetchImpl }, 32 * 1024);
  if (!ok || data.error || !validId(data.id)) {
    throw new Error('Try-on could not start. Check the FASHN key, credits and images.');
  }
  return data.id;
}

export async function pollTryOn({ id, apiKey, fetchImpl = fetch } = {}) {
  if (!validId(id)) throw new Error('Invalid try-on job.');
  const { ok, data } = await request('/status/' + id, null, { apiKey, fetchImpl }, 11 * MIB);
  if (data.id === id && data.status === 'failed') return { state: 'failed' };
  if (!ok || data.error || data.id !== id) throw new Error('Could not check this try-on job.');
  if (PENDING.has(data.status)) return { state: 'pending' };
  if (data.status !== 'completed') throw new Error('Unexpected try-on job status.');
  const image = data.output?.[0];
  if (!Array.isArray(data.output) || !validImage(image, 8 * MIB)) return { state: 'failed' };
  return { state: 'completed', image };
}
