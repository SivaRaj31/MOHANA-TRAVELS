import { call, isOffline } from "./core.js";
export const getStorage = () => ({});
export const ref = (s, path) => ({ path });
const b64 = buf => { let s = ""; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); };
export async function uploadBytes(r, blob, meta) { if (isOffline()) throw new Error("offline"); await call("put", r.path, b64(await blob.arrayBuffer()), (meta && meta.contentType) || blob.type || ""); }
export function uploadBytesResumable(r, blob, meta) {
  let cb = {};
  const p = (async () => { await uploadBytes(r, blob, meta); })();
  return { on: (ev, prog, errFn, done) => { p.then(() => { prog({ bytesTransferred: blob.size, totalBytes: blob.size }); done(); }, errFn); } };
}
export async function getBytes(r) { const x = await call("getfile", r.path); if (!x) throw new Error("not found"); const bin = atob(x.b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; }
export async function getDownloadURL(r) { const x = await call("getfile", r.path); if (!x) throw new Error("not found"); return "data:" + (x.type || "application/octet-stream") + ";base64," + x.b64; }
export const deleteObject = async r => { await call("delfile", r.path); };
