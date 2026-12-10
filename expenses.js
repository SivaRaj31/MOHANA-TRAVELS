import * as S from "../store.js";
import { $, esc, money, num, ymd, fmtDate } from "../util.js";
import { openForm, row, empty } from "./kit.js";
import { tripOptions, opts, EXPENSE_CATS } from "./consts.js";

export function expenseForm({ tripId = "", id = "", back } = {}) {
  const cur = id ? S.get("expenses", id) : null;
  openForm({
    title: cur ? "Edit expense" : "Add expense", kicker: "Expenses", back,
    fields: [
      { k: "tripId", label: "Trip (leave empty for general office expense)", type: "select", options: tripOptions("— general / not for one trip —") },
      { k: "category", label: "Category", type: "select", half: true, options: opts(EXPENSE_CATS) },
      { k: "amount", label: "Amount (₹)", type: "number", req: true, half: true },
      { k: "date", label: "Date", type: "date", req: true, half: true },
      { k: "vendor", label: "Paid to", type: "text", half: true, ph: "Hotel, jeep owner…" },
      { k: "note", label: "Note", type: "textarea", rows: 2 }
    ],
    values: cur || { tripId, category: "Fuel", date: ymd() },
    onSave: v => {
      if (!(v.amount > 0)) return "Enter an amount above zero.";
      if (cur) S.update("expenses", id, S.diff(cur, v)); else S.create("expenses", v);
    },
    onDelete: cur ? () => S.softDelete("expenses", id) : null
  });
}
export function expRow(x, showTrip = true) {
  const t = x.tripId ? S.get("trips", x.tripId) : null;
  return row({ t: x.category + (showTrip ? " — " + (t ? t.customer : "General") : ""), s: [fmtDate(x.date), x.vendor, x.note].filter(Boolean).join(" · "), r: money(x.amount), cls: "neg", act: "exp", id: x.id });
}

let cat = "";
export const expenses = {
  mount(el) {
    el.innerHTML = `<div class="vhead"><div><p class="eyebrow"><span class="dot"></span>Money out</p><h2>Expenses</h2></div>
      <div class="vtools"><select id="expCat"><option value="">All categories</option>${EXPENSE_CATS.map(c => `<option>${esc(c)}</option>`).join("")}</select>
      <button class="btn btn-primary btn-sm" data-act="add">+ Add expense</button></div></div>
      <div class="kpis" data-slot="kpis"></div><div class="list" data-slot="list"></div>`;
    $("#expCat", el).addEventListener("change", e => { cat = e.target.value; this.render(); });
    el.addEventListener("click", e => {
      const b = e.target.closest("[data-act]"); if (!b) return;
      if (b.dataset.act === "add") expenseForm({});
      if (b.dataset.act === "exp") expenseForm({ id: b.dataset.id });
    });
    this.el = el;
  },
  render() {
    const all = S.live("expenses").filter(x => !x.tripId || (S.get("trips", x.tripId) && !S.get("trips", x.tripId).deleted));
    const month = ymd().slice(0, 7), sum = l => l.reduce((s, x) => s + num(x.amount), 0);
    $('[data-slot="kpis"]', this.el).innerHTML =
      `<div class="kpi"><b>${money(sum(all.filter(x => (x.date || "").startsWith(month))))}</b><span>spent this month</span></div>
       <div class="kpi"><b>${money(sum(all))}</b><span>spent, all time</span></div>` +
      (cat ? `<div class="kpi"><b>${money(sum(all.filter(x => x.category === cat)))}</b><span>${esc(cat)}</span></div>` : "");
    const list = all.filter(x => !cat || x.category === cat).sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.createdAt || 0) - (a.createdAt || 0));
    $('[data-slot="list"]', this.el).innerHTML = list.length ? list.map(x => expRow(x)).join("") : empty("No expenses recorded yet.");
  }
};
