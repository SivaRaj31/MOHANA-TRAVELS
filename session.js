// Sign-in, the 4-device registry and remote log-out.
//
// All devices of the account are listed in ONE Firestore document (deviceRegistry/main),
// so "is there a free slot?" is decided atomically in a transaction and the security rules
// can refuse to store more than MAX_DEVICES entries.
import {
  signInWithEmailAndPassword, signOut, onAuthStateChanged, sendPasswordResetEmail,
  updatePassword, reauthenticateWithCredential, EmailAuthProvider
} from "firebase/auth";
import { doc, runTransaction, onSnapshot, terminate, clearIndexedDbPersistence, waitForPendingWrites } from "firebase/firestore";
import { auth, db } from "./fb.js";
import { uid, deviceLabel } from "./util.js";

export const MAX_DEVICES = 4;
const REG = () => doc(db, "deviceRegistry", "main");

export const deviceId = (() => {
  try {
    let id = localStorage.getItem("mt-device-id");
    if (!id) { id = uid(); localStorage.setItem("mt-device-id", id); }
    return id;
  } catch (e) { return uid(); }
})();
export const me = deviceLabel();

export const onAuth = cb => onAuthStateChanged(auth, cb);
export const currentUser = () => auth.currentUser;
export const login = (email, pass) => signInWithEmailAndPassword(auth, email.trim(), pass);
export const resetEmail = email => sendPasswordResetEmail(auth, email.trim());

export async function changePassword(current, next) {
  const u = auth.currentUser;
  await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, current));
  await updatePassword(u, next);
}

function cleanDevices(raw) {
  const out = {};
  Object.keys(raw || {}).forEach(k => { if (raw[k] && raw[k].name) out[k] = raw[k]; }); // ignore half-written entries
  return out;
}

/* Claim a slot for this device. Throws {code:"device-limit", devices} when 4 others are signed in. */
export async function registerDevice() {
  const entry = () => ({ name: me.name, platform: me.platform, addedAt: Date.now(), lastSeen: Date.now() });
  await runTransaction(db, async tx => {
    const snap = await tx.get(REG());
    const devs = cleanDevices(snap.exists() ? snap.data().devices : {});
    if (devs[deviceId]) { devs[deviceId] = { ...devs[deviceId], lastSeen: Date.now(), name: me.name }; }
    else {
      if (Object.keys(devs).length >= MAX_DEVICES) { const e = new Error("Device limit reached"); e.code = "device-limit"; e.devices = devs; throw e; }
      devs[deviceId] = entry();
    }
    tx.set(REG(), { devices: devs });
  });
  try { localStorage.setItem("mt-registered", auth.currentUser.uid); } catch (e) { /* ignore */ }
}
export const wasRegistered = () => { try { return localStorage.getItem("mt-registered") === (auth.currentUser && auth.currentUser.uid); } catch (e) { return false; } };

/* Free a slot (used for "log out this device" and from the limit screen). */
export async function removeDevice(id) {
  await runTransaction(db, async tx => {
    const snap = await tx.get(REG());
    const devs = cleanDevices(snap.exists() ? snap.data().devices : {});
    delete devs[id];
    tx.set(REG(), { devices: devs });
  });
}

export async function heartbeat() {
  try {
    await runTransaction(db, async tx => {
      const snap = await tx.get(REG());
      const devs = cleanDevices(snap.exists() ? snap.data().devices : {});
      if (!devs[deviceId]) return;                       // removed remotely: do not re-add ourselves
      devs[deviceId].lastSeen = Date.now();
      tx.set(REG(), { devices: devs });
    });
  } catch (e) { /* offline: try again next time */ }
}

/* Calls cb(devices) on every change; calls onRemoved() when the SERVER says this device is gone. */
export function watchDevices(cb, onRemoved) {
  return onSnapshot(REG(), snap => {
    const devs = cleanDevices(snap.exists() ? snap.data().devices : {});
    cb(devs);
    if (!snap.metadata.fromCache && snap.exists() && !devs[deviceId]) onRemoved();
  }, () => { /* permission or network errors are handled elsewhere */ });
}

// Leave no business data behind on this phone after signing out or being removed.
export async function wipeLocalAndReload() {
  try { await signOut(auth); } catch (e) { /* ignore */ }
  try { await terminate(db); await clearIndexedDbPersistence(db); } catch (e) { /* ignore */ }
  try { localStorage.removeItem("mt-registered"); localStorage.removeItem("mt-last-sync"); } catch (e) { /* ignore */ }
  location.reload();
}

export async function logout() {
  // give queued offline changes a moment to reach the cloud before the phone forgets them
  try { await Promise.race([waitForPendingWrites(db), new Promise((_, rej) => setTimeout(rej, 4000))]); }
  catch (e) {
    if (!confirm("Some changes have not reached the cloud yet (no internet?). Logging out now will lose them. Log out anyway?")) return;
  }
  try { await Promise.race([removeDevice(deviceId), new Promise((_, rej) => setTimeout(rej, 4000))]); } catch (e) { /* offline: remove it from another device later */ }
  await wipeLocalAndReload();
}
