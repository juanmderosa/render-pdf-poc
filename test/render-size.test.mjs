import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transformSync } from 'esbuild';
import vm from 'node:vm';

async function renderFixture(serverTest) {
  const source = await readFile(new URL('../src/structureRenders.ts', import.meta.url), 'utf8');
  const module = { exports: {} };
  const iframe = { style: {}, setAttribute() {}, remove() {}, contentWindow: {
    remecoListo: true, remecoImagenes: async () => ({ principal: { src: 'data:image/jpeg;base64,eA==', w: 600, h: 400 }, fotos: [], croquis: [] }),
  } };
  const context = { module, exports: module.exports, URLSearchParams, setTimeout,
    console: { log() {}, error() {} }, document: { createElement: () => iframe, body: { appendChild() {} } } };
  vm.runInNewContext(transformSync(source, { loader: 'ts', format: 'cjs' }).code, context);
  await module.exports.getStructureRenders({ width: 10, length: 20, height: 5, material: 'Hierro torsionado',
    structure_type: 'Galpón', enclousure_height: [5], gates_measurements: [], includes_gate: false, number_of_gates: 0 },
    2, { soloFotos: true, serverTest, maxFotos: 0 });
  return iframe;
}

test('uses 600 by 400 for the optimized POC mode', async () => {
  const iframe = await renderFixture(true);
  assert.equal(iframe.style.width, '600px'); assert.equal(iframe.style.height, '400px');
  assert.match(iframe.src, /serverTest=1/);
});

test('keeps the original mode at 1500 by 1000', async () => {
  const iframe = await renderFixture(false);
  assert.equal(iframe.style.width, '1500px'); assert.equal(iframe.style.height, '1000px');
  assert.doesNotMatch(iframe.src, /serverTest=1/);
});
