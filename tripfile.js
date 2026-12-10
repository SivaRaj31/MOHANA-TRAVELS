// "Trip file": everything about one trip in one place — money, expenses, passengers and documents.
import * as S from "../store.js";
import { $, esc, money, num, fmtDate } from "../util.js";
import { openPanel, setPanelLive, openForm, row, empty, chip } from "./kit.js";
import { paymentForm, payRow } from "./payments.js";
import { expenseForm, expRow } from "./expenses.js";
import { uploadForm, docForm, docRow } from "./documents.js";
import { unitLabel } from "./consts.js";

function personForm(tripId, id, back) {
  const cur = id ? S.get("people", id) : null;
  openForm({
    title: cur ? "Edit person" : "Add students / staff", kicker: "Passengers", back,
    fields: [
      { k: "name", label: cur ? "Name" : "Name (or use the list box below)", type: "text", req: !!cur },
      { k: "role", label: "Role", type: "select", half: true, options: [["Student", "Student"], ["Staff", "Staff"], ["Other", "Other"]] },
      { k: "phone", label: "Phone", type: "tel", half: true },
      { k: "details", label: "Class / details", type: "text" },
      ...(cur ? [] : [{ k: "bulk", label: "Add many: one name per line", type: "textarea", rows: 5, ph: "Anitha\nKarthik\nMeena" }])
    ],
    values: cur || { role: "Student" },
    onSave: v => {
      if (cur) { if (!v.name) return "Enter a name."; S.update("people", id, S.diff(cur, { name: v.name, role: v.role, phone: v.phone, details: v.details })); return; }
      const names = [v.name, ...String(v.bulk || "").split("\n")].map(s => s.trim()).filter(Boolean);
      if (!names.length) return "Enter at least one name.";
      names.forEach(n => S.create("people", { tripId, name: n, role: v.role, phone: v.phone, details: v.details }));
    },
    onDelete: cur ? () => S.softDelete("people", id) : null
  });
}

export function openTripFile(id) {
  const reopen = () => openTripFile(id);
  const t0 = S.get("trips", id);
  if (!t0) return;
  let scroll = 0;
  const draw = body => {
    const t = S.get("trips", id);
    if (!t || t.deleted) { body.innerHTML = empty("This trip was removed."); return; }
    const m = S.tripMoney(id);
    const pays = S.live("payments").filter(p => p.tripId === id).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    const exps = S.live("expenses").filter(x => x.tripId === id).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    const ppl = S.live("people").filter(p => p.tripId === id).sort((a, b) => a.name.localeCompare(b.name));
    const docs = S.live("documents").filter(d => d.tripId === id);
    const driver = t.driverId ? S.get("drivers", t.driverId) : null;
    const text = (label, v) => v ? `<div class="block"><h3>${label}</h3><p style="white-space:pre-wrap;font-size:.9rem">${esc(v)}</p></div>` : "";
    body.innerHTML = `
      <p class="tiny">${esc(unitLabel(t.unit))} · ${esc(window.Board.isoRange(t.from, t.to))} · ${esc(t.pax)} passengers · ${chip(t.status, t.status === "Tentative" ? "warn" : "")}</p>
      <p class="tiny">${esc(t.route)} · ${esc(t.phone || "")}${driver ? " · Driver: " + esc(driver.name) : ""}</p>
      <div class="kpis" style="margin-top:12px">
        <div class="kpi"><b>${money(m.total)}</b><span>trip total${t.pricePerPerson ? " (" + money(t.pricePerPerson) + "/person)" : ""}</span></div>
        <div class="kpi good"><b>${money(m.received)}</b><span>received${m.refunded ? " (after " + money(m.refunded) + " refunded)" : ""}</span></div>
        <div class="kpi ${m.balance > 0.5 ? "bad" : ""}"><b>${money(m.balance)}</b><span>balance</span></div>
        <div class="kpi"><b>${money(m.expenses)}</b><span>expenses</span></div>
        <div class="kpi ${m.profit >= 0 ? "good" : "bad"}"><b>${money(m.profit)}</b><span>profit so far</span></div>
      </div>
      <div class="drawer-actions"><button class="btn btn-sm" data-a="edit">Edit trip details</button></div>
      <div class="sec"><h3>Payments &amp; refunds <button class="btn btn-sm" data-a="pay">+ Add</button></h3><div class="list">${pays.length ? pays.map(p => payRow(p, false)).join("") : empty("No payments yet.")}</div></div>
      <div class="sec"><h3>Expenses <button class="btn btn-sm" data-a="exp">+ Add</button></h3><div class="list">${exps.length ? exps.map(x => expRow(x, false)).join("") : empty("No expenses yet.")}</div></div>
      <div class="sec"><h3>Students &amp; staff (${ppl.length}) <button class="btn btn-sm" data-a="ppl">+ Add</button></h3><div class="list">${ppl.length ? ppl.map(p => row({ t: p.name, s: [p.role, p.details, p.phone].filter(Boolean).join(" · "), act: "ppl", id: p.id })).join("") : empty("No names added.")}</div></div>
      <div class="sec"><h3>Documents <button class="btn btn-sm" data-a="doc">+ Upload</button></h3><div class="list">${docs.length ? docs.map(d => docRow(d, false)).join("") : empty("No documents.")}</div></div>
      <div class="sec">${text("Itinerary", t.itinerary)}${text("Food", t.foodDetails)}${text("Accommodation", t.stayDetails)}${text("Note", t.note)}</div>`;
  };
  let wrap = null;
  openPanel(t0.customer, "Trip file", body => {
    wrap = document.createElement("div");   // fresh element per opening, so listeners never pile up
    body.appendChild(wrap);
    draw(wrap);
    const body2 = wrap;
    body2.addEventListener("click", e => {
      const b = e.target.closest("[data-a]"); if (!b) return;
      const a = b.dataset.a;
      if (a === "edit") { $("#panel").hidden = $("#pscrim").hidden = true; window.Board.openDrawer({ trip: id }); }
      if (a === "pay") paymentForm({ tripId: id, back: reopen });
      if (a === "exp") expenseForm({ tripId: id, back: reopen });
      if (a === "ppl") personForm(id, "", reopen);
      if (a === "doc") uploadForm({ tripId: id, back: reopen });
    });
    body2.addEventListener("click", e => {
      const b = e.target.closest("[data-act]"); if (!b) return;
      const rid = b.dataset.id;
      if (b.dataset.act === "pay") paymentForm({ id: rid, back: reopen });
      if (b.dataset.act === "exp") expenseForm({ id: rid, back: reopen });
      if (b.dataset.act === "ppl") personForm(id, rid, reopen);
      if (b.dataset.act === "doc") docForm(rid, reopen);
    });
  });
  setPanelLive(() => { if (!wrap || !wrap.isConnected) return; const p = $("#panel"); scroll = p.scrollTop; draw(wrap); p.scrollTop = scroll; });
}
