import test from 'node:test';
import assert from 'node:assert/strict';
import { startTryOn, pollTryOn } from './tryon-provider.mjs';

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAAFCAIAAADtz9qMAAAAFElEQVR42mNkYGhggAEmBiRAJAcAIIYAir2NeFcAAAAASUVORK5CYII=';
const jpg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAFAAQDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABAb/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCHALkZ/9k=';
const id = '123a87r9-4129-4bb3-be18-9c9fb5bd7fc1-u1';
const apiKey = 'dummy-local-only';
const response = data => async () => Response.json(data);
const noFetch = () => assert.fail('Unexpected network request.');

test('start sends only two selected rasters and fixed model settings to FASHN', async () => {
  let request;
  const start = await startTryOn({
    person: jpg, garment: png, apiKey, prompt: 'untrusted',
    fetchImpl: async (url, options) => {
      request = { url, ...options };
      return Response.json({ id, error: null });
    }
  });
  assert.equal(start, id);
  assert.equal(request.url, 'https://api.fashn.ai/v1/run');
  assert.equal(request.method, 'POST');
  assert.equal(request.headers.Authorization, 'Bearer ' + apiKey);
  assert.equal(request.redirect, 'error');
  assert.equal(request.cache, 'no-store');
  assert.ok(request.signal instanceof AbortSignal);
  assert.deepEqual(JSON.parse(request.body), {
    model_name: 'tryon-v1.6', inputs: {
      model_image: jpg, garment_image: png, category: 'tops', garment_photo_type: 'auto',
      mode: 'balanced', num_samples: 1, output_format: 'jpeg', return_base64: true
    }
  });
});

test('rejects URLs, format mismatch, oversized rasters, fake signatures and payloads', async () => {
  const hugeDimensions = Buffer.from(png.split(',')[1], 'base64');
  hugeDimensions.writeUInt32BE(50000, 16);
  const paddedToLimit = Buffer.alloc(2 * 1024 * 1024);
  const pngBytes = Buffer.from(png.split(',')[1], 'base64');
  pngBytes.copy(paddedToLimit);
  pngBytes.subarray(-12).copy(paddedToLimit, paddedToLimit.length - 12);
  for (const invalid of [
    'https://example.org/person.jpg', 'data:image/svg+xml;base64,' + Buffer.from('<svg/>').toString('base64'),
    jpg.replace('jpeg', 'png'), png + '!', 'data:image/jpeg;base64,/9j/2Q==', null,
    'data:image/png;base64,' + hugeDimensions.toString('base64'),
    'data:image/png;base64,' + paddedToLimit.toString('base64')
  ]) {
    await assert.rejects(startTryOn({ person: invalid, garment: png, apiKey, fetchImpl: noFetch }), /two resized/);
  }
  await assert.rejects(startTryOn({ person: png, garment: 'file:///tmp/pic', apiKey, fetchImpl: noFetch }), /two resized/);
});

test('credentials and identifiers are checked before sending', async () => {
  for (const key of ['', undefined, 'bad\r\ninjected']) {
    await assert.rejects(startTryOn({ person: jpg, garment: png, apiKey: key, fetchImpl: noFetch }), /key/);
  }
  for (const invalid of ['../run', 'id?key=a', 'https://example.org/', 'a/b', 'a'.repeat(129), null]) {
    await assert.rejects(pollTryOn({ id: invalid, apiKey, fetchImpl: noFetch }), /Invalid try-on job/);
  }
  await assert.rejects(startTryOn({ person: jpg, garment: png, apiKey,
    fetchImpl: response({ id: '../other', error: null }) }), /could not start/);
});

test('all documented progress and terminal states map consistently', async () => {
  for (const status of ['starting', 'in_queue', 'processing']) {
    let request;
    const result = await pollTryOn({ id, apiKey, fetchImpl: async (url, options) => {
      request = { url, ...options };
      return Response.json({ id, status, error: null });
    } });
    assert.deepEqual(result, { state: 'pending' });
    assert.equal(request.url, 'https://api.fashn.ai/v1/status/' + id);
    assert.equal(request.method, 'GET');
    assert.equal(request.body, undefined);
  }
  assert.deepEqual(await pollTryOn({ id, apiKey, fetchImpl: response({ id, status: 'completed', output: [jpg] }) }),
    { state: 'completed', image: jpg });
  assert.deepEqual(await pollTryOn({ id, apiKey, fetchImpl: response({ id, status: 'failed', error: { message: apiKey } }) }),
    { state: 'failed' });
});

test('ignores expired or malformed output, URLs and other jobs', async () => {
  for (const output of [['<base64>_expired'], ['https://cdn.example/private'], [], [png.replace('png', 'jpeg')]]) {
    assert.deepEqual(await pollTryOn({ id, apiKey, fetchImpl: response({ id, status: 'completed', output }) }),
      { state: 'failed' });
  }
  await assert.rejects(pollTryOn({ id, apiKey, fetchImpl: response({ id: 'other', status: 'completed', output: [png] }) }),
    /Could not check/);
  await assert.rejects(pollTryOn({ id, apiKey, fetchImpl: response({ id, status: 'unexpected' }) }), /Unexpected/);
});

test('redacts provider and transport errors and rejects oversized responses', async () => {
  for (const fetchImpl of [
    async () => { throw new Error(apiKey + png); },
    async () => Response.json({ error: apiKey + png }, { status: 401 }),
    async () => new Response('x'.repeat(32769)),
    async () => new Response('{}', { headers: { 'content-length': '10000000' } })
  ]) {
    await assert.rejects(startTryOn({ person: jpg, garment: png, apiKey, fetchImpl }), error =>
      !error.message.includes(apiKey) && !error.message.includes(png) && /try-on/i.test(error.message));
  }
});
