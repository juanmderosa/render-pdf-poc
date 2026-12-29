import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRenderer } from '../src/server.mjs';

function fakeBrowser({ fail = false, hang = false, hangClose = false } = {}) {
  const pages = []; let browserCloses = 0;
  const browser = { connected: true, async newPage() {
    const page = { closed: 0, setDefaultTimeout() {}, async setViewport() {}, async setRequestInterception() {}, on() {},
      async goto() {}, async waitForFunction() {},
      async evaluate(_fn, options) { page.options = options; if (hang) return new Promise(() => {}); if (fail) throw new Error('page failed'); return { pdf: Buffer.from('%PDF-1.4').toString('base64'), pages: 2, photos: 5, renderMs: 1, totalMs: 2 }; },
      async close() { page.closed++; if (hangClose) return new Promise(() => {}); } };
    pages.push(page); return page;
  }, async close() { browserCloses++; } };
  return { browser, pages, getBrowserCloses: () => browserCloses };
}

test('reuses the same browser and closes each request page', async () => {
  const f = fakeBrowser(); const render = createRenderer({ browser: f.browser, port: 3000, mode: 'optimized' });
  assert.match((await render()).toString(), /^%PDF-/); assert.match((await render()).toString(), /^%PDF-/);
  assert.equal(f.pages.length, 2); assert.deepEqual(f.pages.map(p => p.closed), [1, 1]); assert.equal(f.getBrowserCloses(), 0);
});

test('closes the request page when generation fails', async () => {
  const f = fakeBrowser({ fail: true }); const render = createRenderer({ browser: f.browser, port: 3000, mode: 'optimized' });
  await assert.rejects(render(), /page failed/); assert.equal(f.pages[0].closed, 1); assert.equal(f.getBrowserCloses(), 0);
});

test('times out a stalled render and closes its page, leaving the browser open', async () => {
  const f = fakeBrowser({ hang: true }); const render = createRenderer({ browser: f.browser, port: 3000, mode: 'optimized', timeoutMs: 30 });
  await assert.rejects(render(), /timed out/); assert.equal(f.pages[0].closed, 1); assert.equal(f.getBrowserCloses(), 0);
});

test('reports fatal cleanup failure rather than hanging indefinitely', async () => {
  const f = fakeBrowser({ hang: true, hangClose: true }); let fatal = 0;
  const render = createRenderer({ browser: f.browser, port: 3000, mode: 'optimized', timeoutMs: 30, cleanupTimeoutMs: 30, onUnrecoverable: () => { fatal++; } });
  await assert.rejects(render(), /timed out/); assert.equal(fatal, 1);
});

test('passes the configured photo count into the browser evaluation', async () => {
  const f = fakeBrowser();
  const render = createRenderer({ browser: f.browser, port: 3000, mode: 'optimized', extraPhotos: 2 });
  await render();
  assert.deepEqual(f.pages[0].options, { mode: 'optimized', extraPhotos: 2 });
});