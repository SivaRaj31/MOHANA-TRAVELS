import { call } from "./core.js";
const KEY = "fake-auth";
const get = () => { try { return JSON.parse(sessionStorage.getItem(KEY)); } catch (e) { return null; } };
const state = { currentUser: get() };
const subs = new Set();
export const getAuth = () => state;
export const onAuthStateChanged = (a, cb) => { subs.add(cb); setTimeout(() => cb(state.currentUser), 0); return () => subs.delete(cb); };
export async function signInWithEmailAndPassword(a, email, pw) {
  const r = await call("login", email, pw);
  if (!r.ok) throw Object.assign(new Error("bad creds"), { code: "auth/invalid-credential" });
  state.currentUser = { email, uid: "u1" }; sessionStorage.setItem(KEY, JSON.stringify(state.currentUser)); subs.forEach(f => f(state.currentUser));
}
export async function signOut() { state.currentUser = null; sessionStorage.removeItem(KEY); subs.forEach(f => f(null)); }
export const sendPasswordResetEmail = async () => {};
export const updatePassword = async (u, pw) => { await call("setpw", pw); };
export const reauthenticateWithCredential = async (u, cred) => { const r = await call("login", u.email, cred.pw); if (!r.ok) throw Object.assign(new Error("wrong"), { code: "auth/invalid-credential" }); };
export const EmailAuthProvider = { credential: (email, pw) => ({ email, pw }) };
