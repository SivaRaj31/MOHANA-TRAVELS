// Node-side "cloud" + Playwright helpers for the browser tests.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const { chromium } = createRequire("/opt/npm-tools/node_modules/")("playwright");
import { applyOp } from "./fake/core.js";

export async function start() {
  const docs = new Map(), files = new Map(), users = { "owner@test.com": "pw123456" };
  const pages = new Set();
  let clock = Date.now();
  const notify = () => pages.forEach(p => p.evaluate(() => window.__fakeChanged && window.__fakeChanged()).catch(() => {}));
  const api = {
    all: () => Object.fromEntries([...docs].map(([k, v]) => [k, v])),
    get: p => docs.get(p) || { data: null, v: 0 },
    write: (ops, reads = {}) => {
      for (const [p, v] of Object.entries(reads)) if ((docs.get(p) || { v: 0 }).v !== v) throw new Error("CONTENTION");
      const tmp = new Map();
      for (const { op, path: p } of ops) {
        const cur = (tmp.has(p) ? tmp.get(p) : (docs.get(p) || {}).data) || undefined;
        const r = applyOp(cur, op, Date.now());
        tmp.set(p, r);
      }
      tmp.forEach((r, p) => { if (r === null) docs.delete(p); else docs.set(p, { data: r, v: ((docs.get(p) || {}).v || 0) + 1 }); });
      setTimeout(notify, 5);
    },
    login: (e, pw) => ({ ok: users[e] === pw }),
    setpw: pw => { users["owner@test.com"] = pw; },
    put: (p, b64, type) => { files.set(p, { b64, type }); },
    getfile: p => files.get(p) || null,
    delfile: p => { files.delete(p); }
  };
  const root = path.resolve("tests/site");
  const server = http.createServer((req, res) => {
    let f = path.join(root, req.url.split("?")[0] === "/" ? "index.html" : req.url.split("?")[0]);
    if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    const ext = path.extname(f);
    res.writeHead(200, { "content-type": { ".html": "text/html", ".js": "text/javascript", ".png": "image/png", ".webmanifest": "application/json" }[ext] || "application/octet-stream" });
    fs.createReadStream(f).pipe(res);
  }).listen(8099);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 420, height: 900 } });
  await ctx.exposeFunction("__fake", (op, ...a) => { try { return api[op](...a); } catch (e) { throw e; } });
  const errors = [];
  async function device(id) {
    const page = await ctx.newPage();
    await page.addInitScript(i => { localStorage.setItem("mt-device-id", i); window.__offline = false; }, id);
    page.on("pageerror", e => errors.push(id + ": " + e.message));
    page.on("console", m => { if (m.type() === "error") errors.push(id + " console: " + m.text()); });
    pages.add(page);
    page.id = id;
    await page.goto("http://localhost:8099/");
    return page;
  }
  return { api, docs, files, device, errors, ctx, notify, close: async () => { await browser.close(); server.close(); } };
}

export async function login(page, email = "owner@test.com", pw = "pw123456") {
  await page.waitForSelector("#gateForm");
  await page.fill("#gateForm [name=email]", email);
  await page.fill("#gateForm [name=password]", pw);
  await page.click("#gateForm button[type=submit]");
}
export async function waitIn(page) { await page.waitForFunction(() => document.body.dataset.auth === "in", null, { timeout: 8000 }); }
export const setOffline = async (page, off) => { await page.evaluate(o => { window.__offline = o; return window.__fakeNet && window.__fakeNet(); }, off); };
