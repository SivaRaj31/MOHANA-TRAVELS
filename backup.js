// Backups: a full JSON copy of every collection is stored in Firebase Storage (backups/<id>.json),
// with a small index record in Firestore. Backups are write-once (the rules do not allow edits or deletes),
// so history cannot be damaged by a mistake on a phone. Uploaded documents are not copied: they stay in
// Storage and the backup keeps their records and paths.
import { doc, setDoc, runTransaction, serverTimestamp, writeBatch, collection, onSnapshot, increment, deleteField, Timestamp } from "firebase/firestore";
import { ref as sref, uploadBytes, getBytes } from "firebase/storage";
import { db, storage } from "./fb.js";
import { COLLS, data, settings, saveSettings } from "./store.js";
import { uid } from "./util.js";
import { me } from "./session.js";

const DAY23 = 23 * 3600e3;
const withTimeout = (p, ms, msg) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]);

export function exportAll() {
  const collections = {};
  COLLS.forEach(c => { collections[c] = [...data[c].values()]; });
  return { app: "mohana-travels", version: 1, createdAt: Date.now(), collections, settings: { ...settings.value } };
}

export async function createBackup(kind = "manual", note = "") {
  if (!navigator.onLine) throw new Error("Backups need an internet connection.");
  const snap = exportAll();
  const json = JSON.stringify(snap);
  const id = uid();
  const path = "backups/" + id + ".json";
  await withTimeout(uploadBytes(sref(storage, path), new Blob([json], { type: "application/json" })), 45000, "Upload timed out. Check the internet and try again.");
  const counts = {};
  COLLS.forEach(c => { counts[c] = snap.collections[c].filter(d => !d.deleted).length; });
  await withTimeout(setDoc(doc(db, "backups", id), { id, kind, note, path, bytes: json.length, counts, by: me.name, createdAt: serverTimestamp() }), 20000, "Could not save the backup record.");
  return id;
}

export function watchBackups(cb) {
  return onSnapshot(collection(db, "backups"), snap => {
    const list = [];
    snap.forEach(d => { const v = d.data({ serverTimestamps: "estimate" }); list.push({ ...v, id: d.id, createdAt: v.createdAt && v.createdAt.toMillis ? v.createdAt.toMillis() : v.createdAt }); });
    cb(list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)));
  }, () => cb([]));
}

export async function loadBackup(b) {
  const buf = await withTimeout(getBytes(sref(storage, b.path)), 60000, "Download timed out.");
  const snap = JSON.parse(new TextDecoder().decode(buf));
  if (!snap || snap.app !== "mohana-travels" || !snap.collections) throw new Error("That is not a Mohana Travels backup.");
  return snap;
}

const LOCAL_ONLY = ["lastDailyBackupAt", "dailyClaimAt"];
function encode(d, actor) {
  const o = {};
  for (const k in d) {
    const v = d[k];
    o[k] = (/At$/.test(k) && typeof v === "number") ? Timestamp.fromMillis(v) : v;
  }
  o.updatedAt = serverTimestamp(); o.updatedBy = actor; o.rev = (Number(d.rev) || 0) + 1;
  return o;
}

/* Put the data back exactly as it was in the backup. Anything created after the backup is moved to the
   recycle bin (not erased), and a safety backup of the current state is taken first. */
export async function restoreBackup(snapshot, progress = () => {}) {
  await createBackup("pre-restore", "Automatic copy taken just before restoring a backup");
  const ops = [];
  COLLS.forEach(c => {
    const keep = new Map((snapshot.collections[c] || []).map(d => [d.id, d]));
    keep.forEach(d => ops.push(b => b.set(doc(db, c, d.id), encode(d, me.name))));
    data[c].forEach(cur => {
      if (!keep.has(cur.id) && !cur.deleted)
        ops.push(b => b.update(doc(db, c, cur.id), { deleted: true, deletedAt: serverTimestamp(), deletedWith: deleteField(), rev: increment(1), updatedAt: serverTimestamp(), updatedBy: me.name }));
    });
  });
  const total = ops.length;
  for (let i = 0; i < total; i += 400) {
    const b = writeBatch(db);
    ops.slice(i, i + 400).forEach(f => f(b));
    await withTimeout(b.commit(), 60000, "Restore did not finish. Check the internet and run it again.");
    progress(Math.min(total, i + 400), total);
  }
  const s = { ...(snapshot.settings || {}) };
  LOCAL_ONLY.forEach(k => delete s[k]); delete s.updatedAt;
  if (Object.keys(s).length) saveSettings(s);
  return total;
}

/* Once a day, the first phone that opens the app after 23 hours makes the backup.
   (The optional Cloud Function in /functions does the same at 2 am even if no phone is open.) */
export async function maybeDailyBackup() {
  const now = Date.now();
  if (now - (settings.value.lastDailyBackupAt || 0) < DAY23 || !navigator.onLine) return null;
  const sref2 = doc(db, "settings", "main");
  let claimed = false;
  try {
    await runTransaction(db, async tx => {
      const v = (await tx.get(sref2)).data() || {};
      const last = Number(v.lastDailyBackupAt) || 0, claim = Number(v.dailyClaimAt) || 0;
      if (now - last < DAY23 || now - claim < 10 * 60e3) return;
      tx.set(sref2, { dailyClaimAt: now }, { merge: true });
      claimed = true;
    });
    if (!claimed) return null;
    const id = await createBackup("daily");
    await setDoc(sref2, { lastDailyBackupAt: Date.now() }, { merge: true });
    return id;
  } catch (e) { console.warn("daily backup skipped:", e.message); return null; }
}
