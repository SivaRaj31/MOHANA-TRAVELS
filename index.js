// OPTIONAL: a backup at 2 am every night even if nobody opens the app.
// Needs the Firebase "Blaze" (pay-as-you-go) plan; the cost for this is normally a few rupees a month or zero.
// Deploy with:  firebase deploy --only functions
const { onSchedule } = require("firebase-functions/v2/scheduler");
const admin = require("firebase-admin");
const { randomUUID } = require("node:crypto");
admin.initializeApp();

const COLLS = ["trips", "customers", "people", "payments", "expenses", "drivers", "documents"];
const plain = v => {
  if (v && typeof v.toMillis === "function") return v.toMillis();
  if (Array.isArray(v)) return v.map(plain);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]));
  return v;
};

exports.nightlyBackup = onSchedule({ schedule: "every day 02:00", timeZone: "Asia/Kolkata", region: "asia-south1" }, async () => {
  const db = admin.firestore();
  const collections = {}, counts = {};
  for (const c of COLLS) {
    const snap = await db.collection(c).get();
    collections[c] = snap.docs.map(d => ({ ...plain(d.data()), id: d.id }));
    counts[c] = collections[c].filter(d => !d.deleted).length;
  }
  const s = await db.doc("settings/main").get();
  const json = JSON.stringify({ app: "mohana-travels", version: 1, createdAt: Date.now(), collections, settings: s.exists ? plain(s.data()) : {} });
  const id = randomUUID(), path = `backups/${id}.json`;
  await admin.storage().bucket().file(path).save(json, { contentType: "application/json" });
  await db.doc(`backups/${id}`).set({ id, kind: "daily", note: "Scheduled nightly backup", path, bytes: json.length, counts, by: "Cloud scheduler", createdAt: admin.firestore.FieldValue.serverTimestamp() });
  await db.doc("settings/main").set({ lastDailyBackupAt: Date.now() }, { merge: true });
});
