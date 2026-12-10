// Side panel, form builder and list-row helpers shared by the screens.
import { $, esc } from "../util.js";

let backFn = null;
export function openPanel(title, kicker, fill) {
  $("#panelTitle").textContent = title;
  $("#panelKicker").innerHTML = '<span class="dot"></span>' + esc(kicker || "");
  const body = $("#panelBody");
  body.innerHTML = "";
  fill(body);
  $("#panel").hidden = $("#pscrim").hidden = false;
  $("#panel").scrollTop = 0;
}
export function closePanel() { $("#panel").hidden = $("#pscrim").hidden = true; $("#panelBody").innerHTML = ""; panelLive = null; }
export const panelOpen = () => !$("#panel").hidden;
export function initPanel() {
  $("#panelClose").addEventListener("click", closePanel);
  $("#pscrim").addEventListener("click", closePanel);
  document.addEventListener("keydown", e => { if (e.key === "Escape" && panelOpen()) closePanel(); });
}
// a function the panel wants called whenever cloud data changes (e.g. the trip file)
export let panelLive = null;
export const setPanelLive = fn => { panelLive = fn; };

/* ---- rows ---- */
export function row({ t, s, r, rs, cls = "", act = "", id = "", chips = "" }) {
  const inner = `<span class="t">${chips}${esc(t)}</span>${s ? `<span class="s">${esc(s)}</span>` : ""}` +
    (r != null ? `<span class="r ${cls}">${esc(r)}${rs ? `<small>${esc(rs)}</small>` : ""}</span>` : "");
  return act ? `<button type="button" class="row" data-act="${act}" data-id="${esc(id)}">${inner}</button>` : `<div class="row">${inner}</div>`;
}
export const chip = (text, kind = "") => `<span class="chip ${kind}">${esc(text)}</span>`;
export const empty = text => `<div class="empty">${esc(text)}</div>`;

/* ---- forms ----
   field: { k, label, type: text|tel|number|date|select|textarea|file, options:[[value,label]], req, ph, half, step, accept, hint } */
function fieldHTML(f, v) {
  const val = v == null ? "" : v;
  const common = `name="${esc(f.k)}"${f.req ? " required" : ""}`;
  let inner;
  if (f.type === "select") {
    inner = `<select ${common}>${(f.options || []).map(([ov, ol]) => `<option value="${esc(ov)}"${String(ov) === String(val) ? " selected" : ""}>${esc(ol)}</option>`).join("")}</select>`;
  } else if (f.type === "textarea") {
    inner = `<textarea ${common} rows="${f.rows || 3}" placeholder="${esc(f.ph || "")}">${esc(val)}</textarea>`;
  } else if (f.type === "file") {
    inner = `<input type="file" ${common} accept="${esc(f.accept || "")}">`;
  } else {
    inner = `<input type="${f.type || "text"}" ${common} value="${esc(val)}" placeholder="${esc(f.ph || "")}"${f.type === "number" ? ` min="0" step="${f.step || "any"}" inputmode="decimal"` : ""}${f.type === "tel" ? ' inputmode="tel"' : ""}>`;
  }
  return `<label>${esc(f.label)}${inner}${f.hint ? `<span class="tiny">${esc(f.hint)}</span>` : ""}</label>`;
}
export function fieldsHTML(fields, values = {}) {
  let out = "", i = 0;
  while (i < fields.length) {
    if (fields[i].half && fields[i + 1] && fields[i + 1].half) {
      out += `<div class="two">${fieldHTML(fields[i], values[fields[i].k])}${fieldHTML(fields[i + 1], values[fields[i + 1].k])}</div>`; i += 2;
    } else { out += fieldHTML(fields[i], values[fields[i].k]); i++; }
  }
  return out;
}
export function readForm(form, fields) {
  const out = {};
  fields.forEach(f => {
    const el = form.elements[f.k];
    if (!el) return;
    if (f.type === "file") out[f.k] = el.files && el.files[0] || null;
    else if (f.type === "number") out[f.k] = el.value === "" ? null : Number(el.value);
    else out[f.k] = el.value.trim();
  });
  return out;
}

/* Opens a form in the side panel.
   onSave(values) returns an error string to show, or nothing to finish.
   back() is called after save/cancel (e.g. to go back to the trip file); otherwise the panel closes. */
export function openForm({ title, kicker, fields, values = {}, submit = "Save", onSave, onDelete, deleteLabel = "Move to recycle bin", extra = "", back }) {
  const done = () => (back ? back() : closePanel());
  openPanel(title, kicker, body => {
    body.innerHTML = `<form novalidate>${fieldsHTML(fields, values)}${extra}
      <p class="form-msg" role="alert"></p>
      <div class="drawer-actions">
        <button class="btn btn-primary" type="submit">${esc(submit)}</button>
        <button class="btn btn-ghost" type="button" data-x="cancel">Cancel</button>
        ${onDelete ? `<button class="btn btn-danger" type="button" data-x="del">${esc(deleteLabel)}</button>` : ""}
      </div></form>`;
    const form = body.firstElementChild, msg = $(".form-msg", form);
    form.addEventListener("submit", async e => {
      e.preventDefault();
      if (!form.reportValidity()) return;
      const btn = $("button[type=submit]", form);
      btn.disabled = true;                                   // one tap = one record
      try {
        const err = await onSave(readForm(form, fields));
        if (err) { msg.textContent = err; btn.disabled = false; return; }
        done();
      } catch (x) { msg.textContent = x.message || "Could not save."; btn.disabled = false; }
    });
    form.addEventListener("click", e => {
      const x = e.target.dataset && e.target.dataset.x;
      if (x === "cancel") done();
      if (x === "del" && confirm("Move this to the recycle bin? You can restore it from Settings.")) { onDelete(); done(); }
    });
    setTimeout(() => { const f = form.querySelector("input:not([type=file]),select,textarea"); if (f && !values.id) f.focus(); }, 80);
  });
}
