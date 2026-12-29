import express from 'express';
import { timingSafeEqual } from 'node:crypto';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const chromiumArgs = Object.freeze([
  '--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage',
  '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
]);
export function resolveExtraPhotos(value = '0') {
  if (!/^[0-5]$/.test(value)) throw new Error('Invalid POC_EXTRA_PHOTOS');
  return Number(value);
}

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

export function createRenderer({ browser, port, mode, extraPhotos = 0, timeoutMs = 120000, cleanupTimeoutMs = 5000, onUnrecoverable = () => {} }) {
  const origin = `http://127.0.0.1:${port}`;
  return async function generatePdf() {
    let page;
    let timedOut = false;
    let timer;
    const operation = async () => {
      const opened = await browser.newPage();
      page = opened;
      if (timedOut) { await opened.close(); throw new Error('Render timed out'); }
      opened.setDefaultTimeout(60000);
      await opened.setViewport({ width: 1500, height: 1000, deviceScaleFactor: 1 });
      await opened.setRequestInterception(true);
      opened.on('request', request => {
        const url = request.url();
        if (url.startsWith(origin + '/') || url.startsWith('data:') || url.startsWith('blob:')) void request.continue();
        else void request.abort();
      });
      opened.on('console', message => {
        const text = message.text();
        if (text.startsWith('poc_stage ')) console.log(text);
        else if (message.type() === 'error') console.error('browser_console_error', text.slice(0, 500));
      });
      opened.on('pageerror', error => console.error('browser_error', error.message));
      console.log('poc_stage page_load_started');
      await opened.goto(origin + '/assets/index.html', { waitUntil: 'load', timeout: 30000 });
      console.log('poc_stage page_load_completed');
      await opened.waitForFunction(() => typeof window.runPoc === 'function');
      console.log('poc_stage render_mode', mode);
      console.log('poc_stage extra_photos', extraPhotos);
      console.log('poc_stage evaluation_started');
      const result = await opened.evaluate(options => window.runPoc(options), { mode, extraPhotos });
      console.log('poc_stage evaluation_completed');
      console.log(JSON.stringify({ event: 'render_complete', renderMs: result.renderMs,
        totalMs: result.totalMs, pages: result.pages, photos: result.photos, nodeRssBytes: process.memoryUsage().rss }));
      return Buffer.from(result.pdf, 'base64');
    };
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => { timedOut = true; console.error('poc_stage page_timeout'); reject(new Error('Render timed out')); }, timeoutMs);
    });
    try {
      return await Promise.race([operation(), timeout]);
    } finally {
      clearTimeout(timer);
      if (page) {
        let cleanupTimer;
        try {
          await Promise.race([page.close(), new Promise((_, reject) => {
            cleanupTimer = setTimeout(() => reject(new Error('Page close timed out')), cleanupTimeoutMs);
          })]);
        } catch (error) {
          console.error('page_cleanup_failed', error.message);
          onUnrecoverable();
        } finally { clearTimeout(cleanupTimer); }
      } else if (timedOut) {
        console.error('page_cleanup_failed', 'Page creation did not finish');
        onUnrecoverable();
      }
    }
  };
}

async function startServer() {
  const token = process.env.POC_TOKEN;
  if (!token || token.length < 32) throw new Error('Set POC_TOKEN to a random secret of at least 32 characters');
  const mode = resolveRenderMode(process.env.POC_RENDER_MODE);
  const extraPhotos = resolveExtraPhotos(process.env.POC_EXTRA_PHOTOS);
  const port = Number(process.env.PORT || 3000);
  const { default: puppeteer } = await import('puppeteer-core');
  console.log('poc_stage browser_launch_started');
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium',
    headless: true, args: [...chromiumArgs] });
  console.log('poc_stage browser_launch_completed');
  let stopping = false;
  browser.on('disconnected', () => {
    if (!stopping) { console.error('browser_disconnected'); process.exit(1); }
  });
  const generate = createRenderer({ browser, port, mode, extraPhotos, onUnrecoverable: () => { console.error('renderer_unrecoverable'); process.exit(1); } });
  const server = createApp({ token, generate }).listen(port, '0.0.0.0', () => console.log(`Listening on ${port}`));
  const shutdown = () => {
    if (stopping) return;
    stopping = true;
    server.close(() => { void browser.close().finally(() => process.exit(0)); });
    setTimeout(() => process.exit(1), 5000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  startServer().catch(error => { console.error('startup_failed', error.message); process.exitCode = 1; });
}
