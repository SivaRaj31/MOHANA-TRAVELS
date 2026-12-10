import * as S from "../store.js";
import { $, esc, money, num, ymd, fmtDate, csv, download } from "../util.js";
import { empty } from "./kit.js";
import { unitLabel } from "./consts.js";

let period = "month", from = "", to = "";
function range() {
  const d = new Date(), y = d.getFullYear(), m = d.getMonth(), p = n => String(n).padStart(2, "0");
  if (period === "month") return [`${y}-${p(m + 1)}-01`, ymd(new Date(y, m + 1, 0))];
  if (period === "last") return [ymd(new Date(y, m - 1, 1)), ymd(new Date(y, m, 0))];
  if (period === "fy") { const sy = m >= 3 ? y : y - 1; return [`${sy}-04-01`, `${sy + 1}-03-31`]; }
  if (period === "custom") return [from || "0000-01-01", to || "9999-12-31"];
  return ["0000-01-01", "9999-12-31"];
}
function build() {
  const [a, b] = range();
  const trips = S.live("trips").filter(t => t.from >= a && t.from <= b).sort((x, y) => x.from.localeCompare(y.from));
  const ids = new Set(trips.map(t => t.id));
  const rows = trips.map(t => ({ t, m: S.tripMoney(t.id) }));
  const general = S.live("expenses").filter(x => !x.tripId && x.date >= a && x.date <= b);
  const cats = {};
  S.live("expenses").filter(x => ids.has(x.tripId)).concat(general).forEach(x => { cats[x.category] = (cats[x.category] || 0) + num(x.amount); });
  const sum = k => rows.reduce((s, r) => s + r.m[k], 0);
  const overhead = general.reduce((s, x) => s + num(x.amount), 0);
  return { a, b, rows, cats, overhead, total: sum("total"), received: sum("received"), balance: sum("balance"), expenses: sum("expenses"), profit: sum("profit") };
}
export const reports = {
  mount(el) {
    el.innerHTML = `<div class="vhead"><div><p class="eyebrow"><span class="dot"></span>Income and expense</p><h2>Reports</h2></div>
      <div class="vtools"><select id="repPeriod"><option value="month">This month</option><option value="last">Last month</option><option value="fy">This financial year</option><option value="all">All time</option><option value="custom">Custom dates</option></select>
      <input type="date" id="repFrom" hidden aria-label="From"><input type="date" id="repTo" hidden aria-label="To">
      <button class="btn btn-sm" data-act="csv">Download CSV</button></div></div>
      <p class="tiny" style="margin-bottom:12px">Trips are counted by their start date. Received is after refunds.</p>
      <div class="kpis" data-slot="kpis"></div>
      <div class="block"><h3>Expenses by category</h3><div class="bars" data-slot="bars"></div></div>
      <div class="list" data-slot="list"></div>`;
    const sync = () => { $("#repFrom", el).hidden = $("#repTo", el).hidden = period !== "custom"; this.render(); };
    $("#repPeriod", el).addEventListener("change", e => { period = e.target.value; sync(); });
    $("#repFrom", el).addEventListener("change", e => { from = e.target.value; this.render(); });
    $("#repTo", el).addEventListener("change", e => { to = e.target.value; this.render(); });
    el.addEventListener("click", e => {
      const b = e.target.closest("[data-act]"); if (!b) return;
      if (b.dataset.act === "csv") {
        const r = build();
        download("mohana-report-" + ymd() + ".csv", csv([
          ["Customer", "Route", "Vehicle", "From", "To", "Passengers", "Total", "Received", "Balance", "Expenses", "Profit"],
          ...r.rows.map(({ t, m }) => [t.customer, t.route, unitLabel(t.unit), t.from, t.to, t.pax, m.total, m.received, m.balance, m.expenses, m.profit]),
          [], ["General expenses (not linked to a trip)", "", "", "", "", "", "", "", "", r.overhead], ["Net after general expenses", "", "", "", "", "", "", "", "", "", r.profit - r.overhead]
        ]), "text/csv");
      }
      if (b.dataset.act === "trip") window.Cloud.openTripFile(b.dataset.id);
    });
    this.el = el;
  },
  render() {
    const r = build(), el = this.el;
    $('[data-slot="kpis"]', el).innerHTML =
      `<div class="kpi"><b>${r.rows.length}</b><span>trips</span></div><div class="kpi"><b>${money(r.total)}</b><span>billed</span></div>
       <div class="kpi good"><b>${money(r.received)}</b><span>received</span></div><div class="kpi ${r.balance > 0.5 ? "bad" : ""}"><b>${money(r.balance)}</b><span>outstanding</span></div>
       <div class="kpi"><b>${money(r.expenses)}</b><span>trip expenses</span></div><div class="kpi ${r.profit >= 0 ? "good" : "bad"}"><b>${money(r.profit)}</b><span>trip profit</span></div>
       <div class="kpi"><b>${money(r.overhead)}</b><span>general expenses</span></div><div class="kpi ${r.profit - r.overhead >= 0 ? "good" : "bad"}"><b>${money(r.profit - r.overhead)}</b><span>net after general</span></div>`;
    const max = Math.max(1, ...Object.values(r.cats));
    const entries = Object.entries(r.cats).sort((x, y) => y[1] - x[1]);
    $('[data-slot="bars"]', el).innerHTML = entries.length ? entries.map(([c, v]) => `<div class="bar"><span>${esc(c)}</span><i style="width:${Math.max(2, 100 * v / max)}%"></i><b>${money(v)}</b></div>`).join("") : empty("No expenses in this period.");
    $('[data-slot="list"]', el).innerHTML = r.rows.length ? r.rows.map(({ t, m }) =>
      `<button type="button" class="row" data-act="trip" data-id="${esc(t.id)}"><span class="t">${esc(t.customer)}</span><span class="s">${esc(t.route)} · ${esc(fmtDate(t.from))} · billed ${esc(money(m.total))} · received ${esc(money(m.received))} · expenses ${esc(money(m.expenses))}</span><span class="r ${m.profit >= 0 ? "pos" : "neg"}">${esc(money(m.profit))}<small>profit</small></span></button>`).join("")
      : empty("No trips in this period.");
  }
};
