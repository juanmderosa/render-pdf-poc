# Remeco PDF rendering proof of concept

An isolated test for generating the existing Remeco structure PDF with Chromium, WebGL software rendering, jsPDF and html2canvas. It uses fictional input, the existing generator assets and an adapted copy of the current PDF helper. It does not connect to Supabase or Google Maps and must not be used as a production API.

## Important limitations

- The original generator and Remeco logo are included. Only upload them to a repository and account authorized to receive customer assets. Use a private repository.
- This experiment launches Chromium without its sandbox and explicitly enables ANGLE with SwiftShader software rendering. In optimized mode, `poc_stage webgl_renderer` logs the renderer reported by WebGL (or `unavailable` when it cannot be read). This is a security tradeoff for an isolated POC, **not a safe production configuration**. The browser only loads the local test page and its local resources; do not add arbitrary URLs, input or customer data.
- The render route requires a secret, uses a fixed fictional fixture and allows one job at a time. A simultaneous request returns 429. One Chromium instance starts before the web service listens; each request creates and closes its own page. A render has a 120-second timeout; the copied render helper itself has a 30-second readiness timeout. If Chromium disconnects or a timed-out page cannot be closed, the process exits so the hosting platform can restart it. Chromium remains resident between requests and uses memory while idle. Slow rendering can fail.
- The original render helper returns empty images on error; the POC checks that the main image and at least four photos exist and fails instead of producing an incomplete PDF.
- Logs include render and PDF elapsed time, photo and page counts, and Node RSS. **Node RSS excludes Chromium**; use Render metrics to inspect the whole instance and peak memory.
- Render Free has 512 MB of RAM, sleeps when idle and is not a production environment. Passing or failing here does not prove capacity or behavior on a 2 GB paid plan. Compare the output visually and test realistic peak concurrency separately.
- The bundled PDF helper is copied from the current project and trimmed after the PDF-building function; it is not automatically synchronized with the source project. Content and commercial details are Remeco-specific.

## Run locally

Install Node 22+ and a compatible Chromium, then run `npm install`, `npm run build`, and `npm test`. Set:

- `POC_TOKEN`: a random secret of at least 32 characters; do not commit it.
- `CHROME_PATH`: absolute path to the Chromium executable. The default is `/usr/bin/chromium`.
- `PORT`: optional; defaults to 3000.
- `POC_EXTRA_PHOTOS`: integer `0` to `5` (default `0`). The principal image is always generated; the value is how many additional views to generate. In Render, update the environment variable and redeploy for each experiment. The PDF displays at most four additional views; when five are generated, the front view is omitted from the grid.
- `POC_RENDER_MODE`: `optimized` (default) or `original` for comparison. The optimized mode reduces 3D texture and shadow sizes, disables antialiasing, and uses a 1200 × 800 viewport for the generator. It may alter appearance; inspect the PDF before accepting it.

Run `npm start`. Use the request below, substituting the actual server URL and token. The endpoint only accepts the built-in fixture.

```sh
curl -X POST "http://localhost:3000/render" -H "Authorization: Bearer YOUR_SECRET" -o poc.pdf
```

`GET /health` is public and only reports availability and whether a job is running. A successful `POST /render` returns a two-page PDF and an `X-Duration-Ms` response header. Check the response status before treating the downloaded file as a PDF. No PDFs are stored on the server.

## Deploy to Render Free

1. Review the files and obtain permission to upload the customer assets. Create a separate private repository containing this directory only.
2. In Render create a **Web Service**, select that repository, set runtime to **Docker**, and choose **Free**. Do not add a database or disk.
3. Configure a strong random `POC_TOKEN` as a secret environment variable. Render sets `PORT`; the Dockerfile sets `CHROME_PATH`.
4. Deploy. Check `/health`, then send the authenticated POST shown above to the Render URL. Do not paste the token into public issue trackers or chat.
5. Record HTTP status, duration header, logs, Render memory/CPU metrics, and inspect the PDF visually. Repeat after the service is warm and with sequential and concurrent requests. The service intentionally rejects concurrent requests rather than queueing them.

Render may charge for some usage over account limits if a payment method is configured; check current account limits and billing before deploying. Render Free sleeps after inactivity and its filesystem is ephemeral.

## What this proves

A successful run proves that this particular fixture and current copied renderer produced a PDF on the tested instance. It does not prove production security, compatibility across all structure options, business-calculation correctness, capacity for 1,000–1,500 jobs per month, or a Render deployment until those are separately tested.
