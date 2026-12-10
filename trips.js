import * as S from "../store.js";
import { $, esc, money, ymd, fmtDate } from "../util.js";
import { row, empty, chip } from "./kit.js";
import { unitLabel } from "./consts.js";

let filter = "upcoming", q = "";
export const trips = {
  mount(el) {
    el.innerHTML = `<div class="vhead"><div><p class="eyebrow"><span class="dot"></span>Every booking</p><h2>Trips</h2></div>
      <div class="vtools"><div class="seg" role="group" aria-label="Filter">
        <button type="button" data-f="upcoming">Upcoming</button><button type="button" data-f="done">Completed</button><button type="button" data-f="all">All</button></div>
        <input type="search" id="tripSearch" placeholder="Search customer, route…" aria-label="Search trips">
        <button class="btn btn-primary btn-sm" data-act="new">+ New trip</button></div></div>
      <div class="list" data-slot="list"></div>`;
    el.addEventListener("click", e => {
      const f = e.target.closest("[data-f]"); if (f) { filter = f.dataset.f; this.render(); return; }
      const b = e.target.closest("[data-act]"); if (!b) return;
      if (b.dataset.act === "new") window.Board.openDrawer({});
      if (b.dataset.act === "trip") window.Cloud.openTripFile(b.dataset.id);
    });
    $("#tripSearch", el).addEventListener("input", e => { q = e.target.value.trim().toLowerCase(); this.render(); });
    this.el = el;
  },
  render() {
    const today = ymd();
    $$seg(this.el);
    let list = S.live("trips");
    if (filter === "upcoming") list = list.filter(t => t.to >= today).sort((a, b) => a.from.localeCompare(b.from));
    else if (filter === "done") list = list.filter(t => t.to < today).sort((a, b) => b.from.localeCompare(a.from));
    else list = list.sort((a, b) => b.from.localeCompare(a.from));
    if (q) list = list.filter(t => [t.customer, t.route, t.phone, t.note].join(" ").toLowerCase().includes(q));
    $('[data-slot="list"]', this.el).innerHTML = list.length ? list.map(t => {
      const m = S.tripMoney(t.id);
      return row({
        t: t.customer, chips: t.status === "Tentative" ? chip("Tentative", "warn") : "",
        s: [t.route, unitLabel(t.unit), window.Board.isoRange(t.from, t.to), t.pax + " pax"].join(" · "),
        r: m.balance > 0.5 ? money(m.balance) : (m.total ? "Paid" : "—"), rs: m.total ? "of " + money(m.total) : "no price set",
        cls: m.balance > 0.5 ? "neg" : "pos", act: "trip", id: t.id
      });
    }).join("") : empty(filter === "done" ? "No completed trips yet." : "No trips here. Tap + New trip, or use the Schedule board.");
  }
};
function $$seg(el) { el.querySelectorAll("[data-f]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.f === filter))); }
