// Agreements, invoices, posters, images and PDFs. Files go to Firebase Storage (documents/<id>/<name>);
// the record (name, kind, trip, path) goes to Firestore so it syncs like everything else.
import { ref as sref, uploadBytesResumable, getDownloadURL } from "firebase/storage";
import * as S from "../store.js";
import { storage } from "../fb.js";
import { $, esc, uid, fmtDate, fmtDateTime } from "../util.js";
import { openForm, row, empty, chip } from "./kit.js";
import { tripOptions, opts, DOC_KINDS } from "./consts.js";

const MAX = 20 * 1024 * 1024;
const urls = new Map();
export function fileUrl(path) {
  if (urls.has(path)) return Promise.resolve(urls.get(path));
  return getDownloadURL(sref(storage, path)).then(u => { urls.set(path, u); return u; });
}
const safe = n => n.replace(/[^\w.\- ]+/g, "_").slice(0, 80) || "file";

export function uploadForm({ tripId = "", back } = {}) {
  openForm({
    title: "Upload document", kicker: "Documents", submit: "Upload", back,
    fields: [
      { k: "file", label: "File (image or PDF, up to 20 MB)", type: "file", req: true, accept: "image/*,application/pdf" },
      { k: "kind", label: "Type", type: "select", half: true, options: opts(DOC_KINDS) },
      { k: "name", label: "Name", type: "text", half: true, ph: "Optional" },
      { k: "tripId", label: "Trip", type: "select", options: tripOptions("— not linked to a trip —") }
    ],
    values: { tripId, kind: "Agreement" },
    onSave: async v => {
      const f = v.file;
      if (!f) return "Choose a file.";
      if (f.size > MAX) return "That file is larger than 20 MB.";
      if (!navigator.onLine) return "Uploading needs an internet connection.";
      const id = uid(), path = "documents/" + id + "/" + safe(f.name);
      const msg = $("#panelBody .form-msg");
      await new Promise((resolve, reject) => {
        const task = uploadBytesResumable(sref(storage, path), f, { contentType: f.type || "application/octet-stream" });
        task.on("state_changed", s => { msg.style.color = "var(--teal)"; msg.textContent = "Uploading " + Math.round(100 * s.bytesTransferred / Math.max(1, s.totalBytes)) + "%…"; }, reject, resolve);
      });
      S.create("documents", { name: v.name || f.name, kind: v.kind, tripId: v.tripId, storagePath: path, contentType: f.type, size: f.size }, id);
    }
  });
}

export function docForm(id, back) {
  const d = S.get("documents", id);
  if (!d) return;
  openForm({
    title: d.name, kicker: d.kind, submit: "Save", back,
    fields: [
      { k: "name", label: "Name", type: "text", req: true },
      { k: "kind", label: "Type", type: "select", half: true, options: opts(DOC_KINDS) },
      { k: "tripId", label: "Trip", type: "select", half: true, options: tripOptions("— none —") }
    ],
    values: d,
    extra: `<a class="btn" id="docOpen" href="#" target="_blank" rel="noopener">Open file</a><p class="tiny">Uploaded ${esc(fmtDateTime(d.createdAt))}</p>`,
    onSave: v => { S.update("documents", id, S.diff(d, v)); },
    onDelete: () => S.softDelete("documents", id)
  });
  fileUrl(d.storagePath).then(u => { const a = $("#docOpen"); if (a) a.href = u; }).catch(() => { const a = $("#docOpen"); if (a) a.textContent = "File unavailable offline"; });
}

export function docRow(d, showTrip = true) {
  const t = d.tripId ? S.get("trips", d.tripId) : null;
  return row({ t: d.name, chips: chip(d.kind), s: [showTrip && t ? t.customer : "", fmtDate(new Date(d.createdAt || Date.now()).toISOString().slice(0, 10)), Math.max(1, Math.round((d.size || 0) / 1024)) + " KB"].filter(Boolean).join(" · "), act: "doc", id: d.id });
}

let kind = "";
export const documents = {
  mount(el) {
    el.innerHTML = `<div class="vhead"><div><p class="eyebrow"><span class="dot"></span>Files</p><h2>Documents</h2></div>
      <div class="vtools"><select id="docKind"><option value="">All types</option>${DOC_KINDS.map(k => `<option>${k}</option>`).join("")}</select>
      <button class="btn btn-primary btn-sm" data-act="add">+ Upload</button></div></div>
      <p class="tiny" style="margin-bottom:12px">Agreements, invoices, posters, photos and PDFs are stored securely in the cloud and open on every device.</p>
      <div class="list" data-slot="list"></div>`;
    $("#docKind", el).addEventListener("change", e => { kind = e.target.value; this.render(); });
    el.addEventListener("click", e => {
      const b = e.target.closest("[data-act]"); if (!b) return;
      if (b.dataset.act === "add") uploadForm({});
      if (b.dataset.act === "doc") docForm(b.dataset.id);
    });
    this.el = el;
  },
  render() {
    const list = S.live("documents").filter(d => !kind || d.kind === kind).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    $('[data-slot="list"]', this.el).innerHTML = list.length ? list.map(d => docRow(d)).join("") : empty("No documents yet. Upload an agreement, invoice or poster.");
  }
};
