import * as S from "../store.js";
import { $, esc, money, num, ymd, fmtDate } from "../util.js";
import { openForm, row, empty, chip } from "./kit.js";
import { tripOptions, opts, PAY_MODES } from "./consts.js";

export function paymentForm({ tripId = "", id = "", back } = {}) {
  const cur = id ? S.get("payments", id) : null;
  openForm({
    title: cur ? "Edit payment" : "Add payment", kicker: "Payments & refunds", back,
    fields: [
      { k: "tripId", label: "Trip", type: "select", req: true, options: tripOptions() },
      { k: "kind", label: "Type", type: "select", half: true, options: [["Advance", "Advance"], ["Payment", "Payment"], ["Refund", "Refund to customer"]] },
      { k: "amount", label: "Amount (₹)", type: "number", req: true, half: true },
      { k: "date", label: "Date", type: "date", req: true, half: true },
      { k: "mode", label: "Paid by", type: "select", half: true, options: opts(PAY_MODES) },
      { k: "note", label: "Note", type: "textarea", rows: 2 }
    ],
    values: cur || { tripId, kind: "Payment", date: ymd(), mode: "Cash" },
    onSave: v => {
      if (!(v.amount > 0)) return "Enter an amount above zero.";
      if (v.kind === "Refund") {
        const m = S.tripMoney(v.tripId), own = cur && cur.tripId === v.tripId && cur.kind === "Refund" ? num(cur.amount) : 0;
        if (v.amount > m.received + own + 0.001) return "Refund is more than the " + money(m.received + own) + " received for this trip.";
      }
      if (cur) S.update("payments", id, S.diff(cur, v)); else S.create("payments", v);
    },
    onDelete: cur ? () => S.softDelete("payments", id) : null
  });
}

export function payRow(p, showTrip = true) {
  const t = S.get("trips", p.tripId) || {};
  const refund = p.kind === "Refund";
  return row({
    t: (showTrip ? (t.customer || "Trip") + " — " : "") + p.kind, chips: "",
    s: [fmtDate(p.date), p.mode, p.note].filter(Boolean).join(" · "),
    r: (refund ? "− " : "+ ") + money(p.amount), cls: refund ? "neg" : "pos", act: "pay", id: p.id
  });
}

let kindFilter = "";
export const payments = {
  mount(el) {
    el.innerHTML = `<div class="vhead"><div><p class="eyebrow"><span class="dot"></span>Money in</p><h2>Payments &amp; refunds</h2></div>
      <div class="vtools"><select id="payKind"><option value="">All types</option><option>Advance</option><option>Payment</option><option>Refund</option></select>
      <button class="btn btn-primary btn-sm" data-act="add">+ Add payment</button></div></div>
      <div class="kpis" data-slot="kpis"></div>
      <div class="block"><h3>Balances to collect</h3><p class="tiny">Trips where the customer still owes money.</p><div class="list" data-slot="due"></div></div>
      <div class="list" data-slot="list"></div>`;
    $("#payKind", el).addEventListener("change", e => { kindFilter = e.target.value; this.render(); });
    el.addEventListener("click", e => {
      const b = e.target.closest("[data-act]"); if (!b) return;
      if (b.dataset.act === "add") paymentForm({});
      if (b.dataset.act === "pay") paymentForm({ id: b.dataset.id });
      if (b.dataset.act === "trip") window.Cloud.openTripFile(b.dataset.id);
    });
    this.el = el;
  },
  render() {
    const el = this.el, all = S.live("payments").filter(p => S.get("trips", p.tripId) && !S.get("trips", p.tripId).deleted);
    const month = ymd().slice(0, 7);
    const inMonth = all.filter(p => (p.date || "").startsWith(month));
    const net = list => list.reduce((s, p) => s + (p.kind === "Refund" ? -num(p.amount) : num(p.amount)), 0);
    const trips = S.live("trips");
    const due = trips.map(t => ({ t, m: S.tripMoney(t.id) })).filter(x => x.m.balance > 0.5).sort((a, b) => a.t.from.localeCompare(b.t.from));
    $('[data-slot="kpis"]', el).innerHTML =
      `<div class="kpi good"><b>${money(net(inMonth))}</b><span>received this month</span></div>
       <div class="kpi bad"><b>${money(due.reduce((s, x) => s + x.m.balance, 0))}</b><span>still to collect</span></div>
       <div class="kpi"><b>${money(net(all))}</b><span>received, all time</span></div>`;
    $('[data-slot="due"]', el).innerHTML = due.length ? due.slice(0, 30).map(({ t, m }) =>
      row({ t: t.customer, s: t.route + " · " + fmtDate(t.from) + " · paid " + money(m.received) + " of " + money(m.total), r: money(m.balance), cls: "neg", act: "trip", id: t.id })).join("")
      : empty("No pending balances.");
    const list = all.filter(p => !kindFilter || p.kind === kindFilter).sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.createdAt || 0) - (a.createdAt || 0));
    $('[data-slot="list"]', el).innerHTML = list.length ? list.map(p => payRow(p)).join("") : empty("No payments recorded yet.");
  }
};
