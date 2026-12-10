import { call, isOffline, encode, decode, applyOp, Timestamp, serverTimestamp, increment, deleteField } from "./core.js";
export { Timestamp, serverTimestamp, increment, deleteField };
export const persistentLocalCache = () => ({}); export const persistentMultipleTabManager = () => ({});
export const initializeFirestore = () => ({ __db: true });
export const collection = (db, c) => ({ kind: "coll", path: c });
export const doc = (db, c, id) => (c && c.kind === "coll") ? { kind: "doc", path: c.path + "/" + id } : { kind: "doc", path: c + "/" + id };

// ---- per page cache and queue ----
const cache = new Map();          // path -> plain data (server state)
const queue = [];                 // unsent ops {op, path}
const watchers = new Set();
let loaded = false;
const now = () => Date.now();
function overlay() {              // cache + unsent writes
  const m = new Map(cache), touched = new Set();
  queue.forEach(({ op, path }) => { try { const r = applyOp(m.get(path), op, now()); if (r === null) m.delete(path); else m.set(path, r); touched.add(path); } catch (e) { /* ignored */ } });
  return { m, touched };
}
async function pull() { if (isOffline()) return; const all = await call("all"); cache.clear(); Object.entries(all).forEach(([k, v]) => cache.set(k, v.data)); versions = Object.fromEntries(Object.entries(all).map(([k, v]) => [k, v.v])); loaded = true; }
let versions = {};
async function flush() {
  if (isOffline()) return;
  while (queue.length) { const q = queue[0]; try { await call("write", [q]); } catch (e) { console.warn("fake flush error", e.message); } queue.shift(); }
  await pull(); fire();
}
const mkDoc = (path, data, pending, fromCache) => ({ id: path.split("/").pop(), exists: () => true, data: () => decode(data), metadata: { hasPendingWrites: pending, fromCache } });
function fire() { watchers.forEach(w => w()); }
window.__fakeChanged = async () => { await pull(); fire(); };
window.__fakeNet = async () => { if (!isOffline()) await flush(); else fire(); };
addEventListener("online", () => {}); // real events are not used; tests call __fakeNet

export function onSnapshot(target, opts, next, err) {
  if (typeof opts === "function") { err = next; next = opts; }
  const run = () => {
    if (!loaded && !isOffline()) return;
    const { m, touched } = overlay();
    const fromCache = isOffline() || !loaded;
    if (target.kind === "coll") {
      const docs = [...m.entries()].filter(([p]) => p.startsWith(target.path + "/") && p.split("/").length === 2).map(([p, d]) => mkDoc(p, d, touched.has(p), fromCache));
      next({ docs, forEach: f => docs.forEach(f), metadata: { fromCache, hasPendingWrites: docs.some(d => d.metadata.hasPendingWrites) } });
    } else {
      const d = m.get(target.path);
      next({ exists: () => !!d, data: () => d && decode(d), metadata: { fromCache, hasPendingWrites: touched.has(target.path) } });
    }
  };
  watchers.add(run);
  (async () => { if (!loaded && !isOffline()) await pull(); run(); })();
  return () => watchers.delete(run);
}
const send = async ops => { queue.push(...ops); fire(); if (!isOffline()) await flush(); };
export const setDoc = (r, data, o) => send([{ path: r.path, op: { type: "set", data: encode(data), merge: !!(o && o.merge) } }]);
export const updateDoc = (r, data) => send([{ path: r.path, op: { type: "update", data: encode(data) } }]);
export const deleteDoc = r => send([{ path: r.path, op: { type: "delete" } }]);
export function writeBatch() {
  const ops = [];
  const b = {
    set: (r, d, o) => { ops.push({ path: r.path, op: { type: "set", data: encode(d), merge: !!(o && o.merge) } }); return b; },
    update: (r, d) => { ops.push({ path: r.path, op: { type: "update", data: encode(d) } }); return b; },
    commit: () => send(ops)
  };
  return b;
}
export async function runTransaction(db, fn) {
  if (isOffline()) throw Object.assign(new Error("Failed to get document because the client is offline."), { code: "unavailable" });
  for (let i = 0; i < 6; i++) {
    const reads = {}, ops = [];
    const tx = {
      get: async r => { const g = await call("get", r.path); reads[r.path] = g.v; return { exists: () => !!g.data, data: () => g.data && decode(g.data) }; },
      set: (r, d, o) => ops.push({ path: r.path, op: { type: "set", data: encode(d), merge: !!(o && o.merge) } }),
      update: (r, d) => ops.push({ path: r.path, op: { type: "update", data: encode(d) } })
    };
    const res = await fn(tx);
    try { await call("write", ops, reads); await pull(); fire(); return res; } catch (e) { if (e.message && e.message.includes("CONTENTION")) continue; throw e; }
  }
  throw new Error("transaction contention");
}
export const waitForPendingWrites = async () => { if (queue.length) { if (isOffline()) await new Promise(() => {}); await flush(); } };
export const terminate = async () => {};
export const clearIndexedDbPersistence = async () => { cache.clear(); queue.length = 0; };
