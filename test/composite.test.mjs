import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

async function setup(failAt = 0) {
  const html = await readFile(new URL('../public/generador/galpon.html', import.meta.url), 'utf8');
  const start = html.indexOf('function fotoURL(diagnose = false) {');
  const end = html.indexOf('function svgAJpg(', start);
  assert.ok(start >= 0 && end > start);
  const logs = []; const calls = [];
  const sky = { id: 'sky' }, scene = { id: 'scene', width: 1200, height: 800 };
  const canvas = { width: 0, height: 0,
    getContext() { return { drawImage(image) { calls.push(image.id); if (calls.length === failAt) throw new Error('draw failed'); } }; },
    toDataURL() { return 'data:image/jpeg;base64,eA=='; } };
  const context = { console: { log: (...a) => logs.push(a.join(' ')) }, galpon: { render() {} },
    document: { getElementById(id) { return id === 'cielo' ? sky : scene; }, createElement() { return canvas; } } };
  vm.runInNewContext(html.slice(start, end), context);
  return { run: (diagnose = true) => context.fotoURL(diagnose), logs, calls };
}

test('logs each canvas composition step without changing image output', async () => {
  const { run, logs, calls } = await setup();
  const result = run();
  assert.equal(result.src, 'data:image/jpeg;base64,eA==');
  assert.equal(result.w, 1200); assert.equal(result.h, 800);
  assert.deepEqual(calls, ['sky', 'scene']);
  assert.ok(logs.includes('poc_stage principal_source_dimensions 1200 800'));
  for (const name of ['canvas_created','canvas_sized','context_ready','sky_started','sky_completed','scene_started','scene_completed'])
    assert.ok(logs.includes(`poc_stage principal_${name}`), name);
});

test('does not claim scene composition completed when drawing fails', async () => {
  const { run, logs } = await setup(2);
  assert.throws(() => run(), /draw failed/);
  assert.ok(logs.includes('poc_stage principal_scene_started'));
  assert.ok(!logs.includes('poc_stage principal_scene_completed'));
});

test('does not emit diagnostics on ordinary image captures', async () => {
  const { run, logs } = await setup(); run(false); assert.deepEqual(logs, []);
});
