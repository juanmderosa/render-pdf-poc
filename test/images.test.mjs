import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

async function makeGenerator(failAt = Infinity) {
  const html = await readFile(new URL('../public/generador/galpon.html', import.meta.url), 'utf8');
  const start = html.indexOf('window.remecoImagenes = async function (op) {');
  const end = html.indexOf('window.remecoListo = true;', start);
  assert.ok(start >= 0 && end > start, 'generator function must be present');
  const logs = [];
  let calls = 0;
  const scene = { setModo() {}, abrir() {}, encuadrar() {}, setVista() {} };
  const context = { window: {}, galpon: scene, C: { ancho: 10, porton: true },
    wait: async () => {}, cotas: async x => x, H: [],
    fotoURL: () => { if (++calls === failAt) throw new Error('capture failed'); return { src: 'data:image/jpeg;base64,eA==', w: 10, h: 10 }; },
    console: { log: (...items) => logs.push(items.join(' ')) } };
  vm.runInNewContext(html.slice(start, end), context);
  return { run: (options = {}) => context.window.remecoImagenes({ croquis: false, ...options }), logs };
}

test('logs the start and completion of the principal image and every view', async () => {
  const { run, logs } = await makeGenerator();
  const result = await run();
  assert.equal(result.fotos.length, 5);
  assert.deepEqual(logs, ['poc_stage image_started principal', 'poc_stage principal_positioned', 'poc_stage principal_wait_completed', 'poc_stage principal_photo_started', 'poc_stage principal_photo_completed', 'poc_stage principal_annotations_started', 'poc_stage principal_annotations_completed', 'poc_stage image_completed principal',
    ...['foto1','foto2','frente','iso','interior'].flatMap(name => [`poc_stage image_started ${name}`, `poc_stage image_completed ${name}`])]);
});

test('does not log completion when an image capture fails', async () => {
  const { run, logs } = await makeGenerator(2);
  await assert.rejects(run(), /capture failed/);
  assert.ok(logs.includes('poc_stage image_started foto1'));
  assert.ok(!logs.includes('poc_stage image_completed foto1'));
});

test('fails instead of hanging when the image used for dimensions cannot load', async () => {
  const html = await readFile(new URL('../public/generador/galpon.html', import.meta.url), 'utf8');
  const start = html.indexOf('function cotas(img) {');
  const end = html.indexOf('window.remecoImagenes = async function', start);
  assert.ok(start >= 0 && end > start);
  class BrokenImage { set src(value) { queueMicrotask(() => this.onerror?.(new Error('decode failed'))); } }
  const context = { Image: BrokenImage, console: { log() {} } };
  vm.runInNewContext(html.slice(start, end), context);
  await assert.rejects(Promise.race([
    context.cotas({ src: 'data:invalid' }),
    new Promise((_, reject) => setTimeout(() => reject(new Error('still pending')), 100)),
  ]), /Unable to load image for dimensions/);
});
test('generates only the principal image when maxFotos is zero, and adds views incrementally', async () => {
  for (const count of [0, 1, 2, 5]) {
    const { run } = await makeGenerator();
    const result = await run({ maxFotos: count });
    assert.ok(result.principal);
    assert.equal(result.fotos.length, count);
  }
});