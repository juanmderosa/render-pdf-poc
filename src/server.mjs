import express from 'express';
import { timingSafeEqual } from 'node:crypto';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function resolveRenderMode(value = 'optimized') {
  if (value !== 'optimized' && value !== 'original') throw new Error('Invalid POC_RENDER_MODE');
  return value;
}

export function createApp({ token, generate }) {
  const app = express();
  let busy = false;
  app.disable('x-powered-by');
  app.use('/generador', express.static(path.join(root, 'public/generador')));
  app.use('/assets', express.static(path.join(root, 'public')));
  app.get('/health', (_req, res) => res.json({ ok: true, busy }));
  app.post('/render', async (req, res) => {
    const provided = Buffer.from(req.get('authorization') ?? '');
    const expected = Buffer.from(`Bearer ${token}`);
    if (!token || provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    if (busy) return res.status(429).json({ error: 'Render already in progress' });
    busy = true;
    const start = performance.now();
    console.log('poc_stage render_request_started');
    try {
      const pdf = await generate();
      if (!Buffer.isBuffer(pdf) || pdf.subarray(0, 5).toString() !== '%PDF-') throw new Error('Invalid PDF');
      res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="poc.pdf"',
        'Cache-Control': 'no-store', 'X-Duration-Ms': String(Math.round(performance.now() - start)) });
      console.log('poc_stage render_request_completed');
      return res.send(pdf);
    } catch (error) {
      console.error('render_failed', error.message);
      return res.status(500).json({ error: 'Render or PDF generation failed' });
    } finally { busy = false; }
  });
  return app;
}

async function generatePdf(port, mode) {
  const { default: puppeteer } = await import('puppeteer-core');
  const origin = `http://127.0.0.1:${port}`;
  let browser;
  let timer;
  try {
    console.log('poc_stage browser_launch_started');
    browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
      headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage',
        '--enable-unsafe-swiftshader'] });
    console.log('poc_stage browser_launch_completed');
    timer = setTimeout(() => { console.error('poc_stage browser_timeout_close_started'); void browser.close(); }, 120000);
    const page = await browser.newPage();
    page.setDefaultTimeout(60000);
    await page.setViewport({ width: 1500, height: 1000, deviceScaleFactor: 1 });
    await page.setRequestInterception(true);
    page.on('request', request => {
      const url = request.url();
      if (url.startsWith(origin + '/') || url.startsWith('data:') || url.startsWith('blob:')) void request.continue();
      else void request.abort();
    });
    page.on('console', message => {
      const text = message.text();
      if (text.startsWith('poc_stage ')) console.log(text);
      else if (message.type() === 'error') console.error('browser_console_error', text.slice(0, 500));
    });
    page.on('pageerror', error => console.error('browser_error', error.message));
    console.log('poc_stage page_load_started');
    await page.goto(origin + '/assets/index.html', { waitUntil: 'load', timeout: 30000 });
    console.log('poc_stage page_load_completed');
    await page.waitForFunction(() => typeof window.runPoc === 'function');
    console.log('poc_stage render_mode', mode);
    console.log('poc_stage evaluation_started');
    const result = await page.evaluate(mode => window.runPoc(mode), mode);
    console.log('poc_stage evaluation_completed');
    console.log(JSON.stringify({ event: 'render_complete', renderMs: result.renderMs,
      totalMs: result.totalMs, pages: result.pages, photos: result.photos, nodeRssBytes: process.memoryUsage().rss }));
    return Buffer.from(result.pdf, 'base64');
  } finally {
    clearTimeout(timer);
    if (browser) await browser.close().catch(() => {});
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const token = process.env.POC_TOKEN;
  if (!token || token.length < 32) throw new Error('Set POC_TOKEN to a random secret of at least 32 characters');
  const mode = resolveRenderMode(process.env.POC_RENDER_MODE);
  const port = Number(process.env.PORT || 3000);
  createApp({ token, generate: () => generatePdf(port, mode) }).listen(port, '0.0.0.0', () => console.log(`Listening on ${port}`));
}
