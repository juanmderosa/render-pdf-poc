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
