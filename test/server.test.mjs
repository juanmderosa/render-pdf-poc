import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.mjs';

test('only authorized requests can obtain a PDF and failures are not successful', async () => {
  let fail = false;
  const app = createApp({ token: 'test-secret', generate: async () => { if (fail) throw new Error('render failed'); return Buffer.from('%PDF-1.4\n%%EOF'); } });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(`${base}/render`, { method: 'POST' })).status, 401);
    const options = { method: 'POST', headers: { authorization: 'Bearer test-secret' } };
    const ok = await fetch(`${base}/render`, options);
    assert.equal(ok.status, 200);
    assert.match(ok.headers.get('content-type'), /application\/pdf/);
    assert.match(await ok.text(), /^%PDF-/);
    fail = true;
    assert.equal((await fetch(`${base}/render`, options)).status, 500);
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

test('logs request start and completion without logging the token', async () => {
  const entries = [];
  const original = console.log;
  console.log = (...args) => entries.push(args.join(' '));
  const server = createApp({ token: 'private-test-secret', generate: async () => Buffer.from('%PDF-1.4\n%%EOF') }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/render`, { method: 'POST', headers: { authorization: 'Bearer private-test-secret' } });
    assert.equal(response.status, 200);
    assert.match(entries.join('\n'), /render_request_started/);
    assert.match(entries.join('\n'), /render_request_completed/);
    assert.doesNotMatch(entries.join('\n'), /private-test-secret/);
  } finally {
    console.log = original;
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test('selects the optimized mode by default and preserves the original mode', async () => {
  const { resolveRenderMode } = await import('../src/server.mjs');
  assert.equal(resolveRenderMode(), 'optimized');
  assert.equal(resolveRenderMode('optimized'), 'optimized');
  assert.equal(resolveRenderMode('original'), 'original');
  assert.throws(() => resolveRenderMode('unexpected'), /POC_RENDER_MODE/);
});

test('rejects overlapping renders and accepts a request after completion', async () => {
  let release, started;
  const began = new Promise(resolve => { started = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  const server = createApp({ token: 'test-secret', generate: async () => { started(); await gate; return Buffer.from('%PDF-1.4'); } }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const options = { method: 'POST', headers: { authorization: 'Bearer test-secret' } };
  try {
    const first = fetch(`${base}/render`, options);
    await began;
    assert.equal((await fetch(`${base}/render`, options)).status, 429);
    release();
    assert.equal((await first).status, 200);
    assert.equal((await fetch(`${base}/render`, options)).status, 200);
  } finally { release(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});

test('launch options explicitly select SwiftShader while preserving POC flags', async () => {
  const { chromiumArgs } = await import('../src/server.mjs');
  for (const flag of ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']) {
    assert.ok(chromiumArgs.includes(flag), flag);
  }
});

test('validates the requested number of extra photos', async () => {
  const { resolveExtraPhotos } = await import('../src/server.mjs');
  assert.equal(resolveExtraPhotos(), 0);
  for (const value of ['0', '1', '2', '3', '4', '5']) assert.equal(resolveExtraPhotos(value), Number(value));
  for (const value of ['', '-1', '6', '1.5', 'abc', ' 1']) assert.throws(() => resolveExtraPhotos(value), /POC_EXTRA_PHOTOS/);
});
