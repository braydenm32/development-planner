#!/usr/bin/env node
// The website's Content-Security-Policy (public/_headers) against the built app: serves dist/
// with the headers _headers gives every page, then in headless Chrome opens the example project,
// the map, Site and Design 3D, downloads the PDF plans, reads that PDF back in (the PDF reader's
// worker) and downloads a 3MF (the 3D print maths' wasm). Prints every CSP violation and page
// error, and exits 1 if there is any.
//
//   npx vite build
//   PLAYWRIGHT=/path/to/playwright-core/index.mjs CHROME=/usr/bin/google-chrome node scripts/check-csp.mjs
//
// CSP='...' tries another policy in place of the one in _headers.

import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DIST = fileURLToPath(new URL("../dist/", import.meta.url));
const { chromium } = await import(process.env.PLAYWRIGHT ?? "playwright");

// ---------------------------------------------------------------------------
// The server: dist/, the headers _headers names (its one /* block), the page for app routes.

const headers = {};
for (const l of readFileSync(join(DIST, "_headers"), "utf8").split("\n")) {
  const m = /^\s+([A-Za-z-]+):\s*(.+)$/.exec(l);
  if (m) headers[m[1]] = m[2];
}
if (process.env.CSP) headers["Content-Security-Policy"] = process.env.CSP;
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
  ".json": "application/json",
};
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  // No cloud here: the app carries on without one.
  if (path.startsWith("/api/")) {
    res.writeHead(404, { "content-type": "application/json" });
    return res.end('{"error":"not-found"}');
  }
  let f = join(DIST, path);
  if (!existsSync(f) || statSync(f).isDirectory()) f = join(DIST, "index.html");
  res.writeHead(200, {
    ...headers,
    "content-type": TYPES[extname(f)] ?? "application/octet-stream",
  });
  res.end(readFileSync(f));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const BASE = `http://127.0.0.1:${server.address().port}/`;

// ---------------------------------------------------------------------------
// The browser.

const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ["--no-sandbox"],
});
const ctx = await browser.newContext({
  acceptDownloads: true,
  viewport: { width: 1440, height: 900 },
});
await ctx.addInitScript(() => {
  window.__csp = [];
  document.addEventListener("securitypolicyviolation", (e) =>
    window.__csp.push(
      `${e.violatedDirective} ${e.blockedURI} ${e.sourceFile ?? ""}:${e.lineNumber ?? ""}`,
    ),
  );
});
const page = await ctx.newPage();
const logs = [];
page.on(
  "console",
  (m) =>
    /Content.Security.Policy|Refused to/i.test(m.text()) &&
    logs.push(`console: ${m.text()}`),
);
page.on("pageerror", (e) => logs.push(`pageerror: ${e}`));
let failed = 0;
const step = async (name, fn) => {
  try {
    await fn();
    console.log("ok   ", name);
  } catch (e) {
    failed++;
    console.log("FAIL ", name, String(e).split("\n")[0]);
  }
};
const go = async (hash, ms = 4000) => {
  await page.evaluate((h) => (location.hash = h), hash);
  await page.waitForTimeout(ms);
};
await step("open the app", async () => {
  await page.goto(BASE);
  await page.waitForTimeout(3000);
});
await step("open the example", async () => {
  await page
    .getByRole("button", { name: /Open an example/ })
    .first()
    .click();
  await page.waitForSelector(".app-shell", { timeout: 30000 });
  await page.waitForTimeout(4000);
});
await step("map tab", () => go("#/site/map?view=plan", 6000));
await step("site 3D", () => go("#/site/3d?view=3d", 6000));
await step("design 3D", () => go("#/design/plan?view=3d", 5000));
let pdfPath = null;
await step("PDF export", async () => {
  await go("#/share/plans?view=plan", 3000);
  const [dl] = await Promise.all([
    page.waitForEvent("download", { timeout: 120000 }),
    page.getByRole("button", { name: "Download PDF" }).click(),
  ]);
  pdfPath = await dl.path();
  console.log("      pdf", dl.suggestedFilename());
});
await step("3MF (wasm)", async () => {
  await go("#/share/3d-print?view=3d", 5000);
  const [dl] = await Promise.all([
    page.waitForEvent("download", { timeout: 180000 }),
    page.getByRole("button", { name: "Download 3MF" }).first().click(),
  ]);
  console.log("      3mf", dl.suggestedFilename());
});
await step("read a PDF back (PDF worker)", async () => {
  await go("#/site/features?view=plan", 3000);
  const input = page.locator('input[type=file][accept*="pdf"]').first();
  await input.setInputFiles({
    name: "plans.pdf",
    mimeType: "application/pdf",
    buffer: readFileSync(pdfPath),
  });
  await page.waitForTimeout(8000);
});
const csp = await page.evaluate(() => window.__csp);
console.log("\nCSP violations:", csp.length);
for (const v of csp) console.log("  ", v);
console.log("Console and page errors:", logs.length);
for (const l of logs) console.log("  ", l.slice(0, 300));
await browser.close();
server.close();
process.exit(failed || csp.length || logs.length ? 1 : 0);
