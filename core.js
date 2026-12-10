// Test stand-in for Firebase. ONE node-side store (exposed to every page as window.__fake) plays the cloud;
// each page keeps a cache + a queue of unsent writes so offline behaviour can be simulated.
// It does NOT enforce security rules and is not Firestore: it only lets the real app code run end to end.
export const call = (...a) => window.__fake(...a);
export const isOffline = () => !!window.__offline;

const sv = (kind, n) => ({ __sv: kind, n });
export const serverTimestamp = () => sv("ts");
export const increment = n => sv("inc", n);
export const deleteField = () => sv("del");
export class Timestamp { constructor(ms) { this.ms = ms; } toMillis() { return this.ms; } static fromMillis(ms) { return new Timestamp(ms); } static now() { return new Timestamp(Date.now()); } }

export const encode = v => {
  if (v instanceof Timestamp) return { __ts: v.ms };
  if (Array.isArray(v)) return v.map(encode);
  if (v && typeof v === "object" && !v.__sv) { const o = {}; for (const k in v) if (v[k] !== undefined) o[k] = encode(v[k]); return o; }
  return v;
};
export const decode = v => {
  if (v && typeof v === "object") {
    if ("__ts" in v) return new Timestamp(v.__ts);
    if (Array.isArray(v)) return v.map(decode);
    const o = {}; for (const k in v) o[k] = decode(v[k]); return o;
  }
  return v;
};
// apply an op to a plain doc (used both by node and for the local overlay)
export function applyOp(cur, op, now) {
  const walk = (base, data) => {
    const out = { ...base };
    for (const k in data) {
      const v = data[k];
      if (v && v.__sv === "ts") out[k] = { __ts: now };
      else if (v && v.__sv === "inc") out[k] = (Number(out[k]) || 0) + v.n;
      else if (v && v.__sv === "del") delete out[k];
      else out[k] = v;
    }
    return out;
  };
  if (op.type === "set") return op.merge ? walk(cur || {}, op.data) : walk({}, op.data);
  if (op.type === "update") { if (!cur) throw Object.assign(new Error("No document to update"), { code: "not-found" }); return walk(cur, op.data); }
  if (op.type === "delete") return null;
}
