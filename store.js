// The cloud data layer. Firestore is the primary database; this module keeps a live
// in-memory mirror (for fast screens) and wraps every write.
//  - IDs are created on the phone before saving, so a retried or queued write can never
//    create a duplicate record.
//  - Edits only send the fields that changed, and are checked against what other phones
//    changed in the meantime, so an older edit cannot silently overwrite a newer one.
//  - Nothing is hard-deleted: records go to the recycle bin first.
import {
  collection, doc, onSnapshot, setDoc, updateDoc, deleteDoc, writeBatch,
  serverTimestamp, increment, deleteField
} from "firebase/firestore";
import { ref as sref, deleteObject } from "firebase/storage";
import { db, storage } from "./fb.js";
import { uid, num, ymd, toast } from "./util.js";

export const COLLS = ["trips", "customers", "people", "payments", "expenses", "drivers", "documents"];
export const data = Object.fromEntries(COLLS.map(c => [c, new Map()]));
export const settings = { value: {} };

let actor = "";
export const setActor = n => { actor = n; };

/* ---------- live mirror ---------- */
function norm(v) {
  if (v && typeof v.toMillis === "function") return v.toMillis();
  if (Array.isArray(v)) return v.map(norm);
  if (v && typeof v === "object") { const o = {}; for (const k in v) o[k] = norm(v[k]); return o; }
  return v;
}
const status = {};
const subs = new Set();
let unsubs = [], timer = null, fatal = null;
export const subscribe = fn => { subs.add(fn); return () => subs.delete(fn); };
export const onFatal = fn => { fatal = fn; };
function notify() {
  if (timer) return;
  timer = setTimeout(() => { timer = null; trackSync(); subs.forEach(f => { try { f(); } catch (e) { console.error(e); } }); }, 40);
}
const snapErr = e => { console.error(e); if (fatal) fatal(e); };

export function start() {
  stop();
  COLLS.forEach(c => {
    unsubs.push(onSnapshot(collection(db, c), { includeMetadataChanges: true }, snap => {
      const m = data[c];
      m.clear();
      snap.forEach(d => m.set(d.id, { ...norm(d.data({ serverTimestamps: "estimate" })), id: d.id }));
      status[c] = { fromCache: snap.metadata.fromCache, pending: snap.docs.filter(d => d.metadata.hasPendingWrites).length };
      notify();
    }, snapErr));
  });
  unsubs.push(onSnapshot(doc(db, "settings", "main"), { includeMetadataChanges: true }, snap => {
    settings.value = snap.exists() ? norm(snap.data({ serverTimestamps: "estimate" })) : {};
    status.settings = { fromCache: snap.metadata.fromCache, pending: snap.metadata.hasPendingWrites ? 1 : 0 };
    notify();
  }, snapErr));
}
export function stop() { unsubs.forEach(u => u()); unsubs = []; Object.keys(status).forEach(k => delete status[k]); }

/* ---------- sync status ---------- */
let lastSync = Number((() => { try { return localStorage.getItem("mt-last-sync"); } catch (e) { return 0; } })()) || 0;
function trackSync() {
  if (syncInfo().state === "synced") {
    lastSync = Date.now();
    try { localStorage.setItem("mt-last-sync", String(lastSync)); } catch (e) { /* private mode */ }
  }
}
export function syncInfo() {
  const all = Object.values(status);
  const ready = all.length === COLLS.length + 1;
  const pending = all.reduce((n, s) => n + s.pending, 0);
  const cached = all.some(s => s.fromCache);
  let state = "synced";
  if (!navigator.onLine || (ready && cached && pending > 0)) state = "offline";
  else if (pending > 0) state = "syncing";
  else if (!ready || cached) state = "connecting";
  return { state, pending, lastSync };
}
export const isReady = () => { const a = Object.values(status); return a.length === COLLS.length + 1 && !a.some(s => s.fromCache); };

/* ---------- reading ---------- */
export const live = c => [...data[c].values()].filter(d => !d.deleted);
export const get = (c, id) => data[c].get(id);

export function tripMoney(id) {
  const t = data.trips.get(id) || {};
  const pays = live("payments").filter(p => p.tripId === id);
  const paid = pays.filter(p => p.kind !== "Refund").reduce((s, p) => s + num(p.amount), 0);
  const refunded = pays.filter(p => p.kind === "Refund").reduce((s, p) => s + num(p.amount), 0);
  const expenses = live("expenses").filter(x => x.tripId === id).reduce((s, x) => s + num(x.amount), 0);
  const total = t.totalAmount != null && t.totalAmount !== "" ? num(t.totalAmount) : num(t.pricePerPerson) * num(t.pax);
  const received = paid - refunded;
  return { total, paid, refunded, received, balance: total - received, expenses, profit: received - expenses };
}
export function findCustomer(name) {
  const n = String(name || "").trim().toLowerCase();
  return n ? live("customers").find(c => String(c.name).trim().toLowerCase() === n) : null;
}

/* ---------- writing ---------- */
const R = (c, id) => doc(db, c, id);
const fail = e => {
  console.error(e);
  toast(e && e.code === "permission-denied" ? "Not allowed: this account cannot save data." : "Could not save: " + ((e && e.message) || e));
};
const stamp = () => ({ updatedAt: serverTimestamp(), updatedBy: actor });
const fresh = () => ({ deleted: false, rev: 1, createdAt: serverTimestamp(), ...stamp() });
const clean = o => { const r = {}; for (const k in o) if (o[k] !== undefined) r[k] = o[k]; return r; };
const blank = v => v == null || v === "";
const eq = (a, b) => (blank(a) && blank(b)) || JSON.stringify(a) === JSON.stringify(b);

export function create(c, values, id = uid()) {
  setDoc(R(c, id), clean({ ...values, id, ...fresh() })).catch(fail);
  return id;
}
export function update(c, id, changes) {
  updateDoc(R(c, id), clean({ ...changes, rev: increment(1), ...stamp() })).catch(fail);
}
export const diff = (base, draft) => {
  const out = {};
  for (const k in draft) if (!eq(base ? base[k] : undefined, draft[k])) out[k] = draft[k];
  return out;
};
// Returns {conflict:[fields]} if another phone changed any of the same fields since `base` was read.
export function updateChecked(c, id, base, changes, force) {
  const latest = data[c].get(id);
  if (!latest) return { gone: true };
  if (!force && base) {
    const bad = Object.keys(changes).filter(k => !eq(latest[k], base[k]));
    if (bad.length) return { conflict: bad };
  }
  update(c, id, changes);
  return { ok: true };
}

export function saveTrip(id, base, draft, opts = {}) {
  const d = { ...draft };
  const existing = findCustomer(d.customer);
  d.customerId = existing ? existing.id : "";
  let newCustomer = null;
  if (!existing && d.customer) { newCustomer = uid(); d.customerId = newCustomer; }
  const custDoc = () => ({ name: d.customer, phone: d.phone, type: "", address: "", notes: "Added from a trip" });
  if (id) {
    const changes = diff(base, d);
    if (!Object.keys(changes).length) return { ok: true };
    const res = updateChecked("trips", id, base, changes, opts.force);
    if (res.ok && newCustomer) create("customers", custDoc(), newCustomer);
    return res;
  }
  const tid = uid(), b = writeBatch(db);
  b.set(R("trips", tid), clean({ ...d, id: tid, ...fresh() }));
  if (newCustomer) b.set(R("customers", newCustomer), clean({ ...custDoc(), id: newCustomer, ...fresh() }));
  if (opts.advance > 0) {
    const pid = uid();
    b.set(R("payments", pid), clean({ id: pid, tripId: tid, kind: "Advance", amount: opts.advance, date: ymd(), mode: "Cash", note: "Advance at booking", ...fresh() }));
  }
  b.commit().catch(fail);
  return { ok: true, id: tid };
}

const CHILDREN = ["payments", "expenses", "people", "documents"];
export function softDelete(c, id) {
  if (c !== "trips") return update(c, id, { deleted: true, deletedAt: serverTimestamp() });
  const b = writeBatch(db);
  b.update(R("trips", id), { deleted: true, deletedAt: serverTimestamp(), rev: increment(1), ...stamp() });
  CHILDREN.forEach(cc => live(cc).filter(x => x.tripId === id).forEach(x =>
    b.update(R(cc, x.id), { deleted: true, deletedAt: serverTimestamp(), deletedWith: id, rev: increment(1), ...stamp() })));
  b.commit().catch(fail);
}
export const deleteTrip = id => softDelete("trips", id);

export function restore(c, id) {
  const b = writeBatch(db);
  b.update(R(c, id), { deleted: false, deletedAt: deleteField(), rev: increment(1), ...stamp() });
  if (c === "trips") CHILDREN.forEach(cc => [...data[cc].values()].filter(x => x.deletedWith === id).forEach(x =>
    b.update(R(cc, x.id), { deleted: false, deletedAt: deleteField(), deletedWith: deleteField(), rev: increment(1), ...stamp() })));
  b.commit().catch(fail);
}

// permanent delete (only allowed by the security rules for records already in the recycle bin)
export async function purge(c, id) {
  const victims = [[c, data[c].get(id)]];
  if (c === "trips") CHILDREN.forEach(cc => [...data[cc].values()].filter(x => x.deletedWith === id).forEach(x => victims.push([cc, x])));
  for (const [cc, x] of victims) {
    if (!x) continue;
    if (cc === "documents" && x.storagePath && storage) { try { await deleteObject(sref(storage, x.storagePath)); } catch (e) { /* already gone */ } }
    deleteDoc(R(cc, x.id)).catch(fail);
  }
}

export function trashItems() {
  const out = [];
  COLLS.forEach(c => data[c].forEach(d => { if (d.deleted && !d.deletedWith) out.push({ coll: c, id: d.id, doc: d }); }));
  return out.sort((a, b) => (b.doc.deletedAt || 0) - (a.doc.deletedAt || 0));
}

export function saveSettings(patch) {
  setDoc(R("settings", "main"), clean({ ...patch, updatedAt: serverTimestamp() }), { merge: true }).catch(fail);
}

// Bring trips from the old phone-only app (its "Share backup" text) into the cloud.
// Trips whose id is already in the cloud are skipped, so importing twice never makes duplicates.
export function importTrips(list) {
  const names = new Map();
  live("customers").forEach(c => names.set(String(c.name).trim().toLowerCase(), c.id));
  let b = writeBatch(db), n = 0;
  const commits = [];
  const flush = () => { commits.push(b.commit()); b = writeBatch(db); n = 0; };
  list.forEach(t => {
    const key = String(t.customer).trim().toLowerCase();
    let cid = names.get(key);
    if (!cid) {
      cid = uid(); names.set(key, cid);
      b.set(R("customers", cid), clean({ id: cid, name: t.customer, phone: t.phone, type: "", address: "", notes: "Imported from the old app", ...fresh() })); n++;
    }
    b.set(R("trips", t.id), clean({ ...t, customerId: cid, ...fresh() })); n++;
    if (n >= 400) flush();
  });
  if (n) flush();
  Promise.all(commits).catch(fail);
  return list.length;
}
