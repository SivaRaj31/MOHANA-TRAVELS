import * as S from "../store.js";
import { $, esc, money, fmtDate } from "../util.js";
import { openForm, row, empty } from "./kit.js";
import { opts } from "./consts.js";

const TYPES = ["", "School", "College", "Company", "Family", "Group", "Other"];
const tripsOf = c => S.live("trips").filter(t => t.customerId === c.id || String(t.customer).trim().toLowerCase() === String(c.name).trim().toLowerCase());

function customerForm(id) {
  const cur = id ? S.get("customers", id) : null;
  const t = cur ? tripsOf(cur) : [];
  openForm({
    title: cur ? cur.name : "New customer", kicker: "Customer",
    fields: [
      { k: "name", label: "Name / organisation", type: "text", req: true },
      { k: "phone", label: "Contact number", type: "tel", req: true, half: true },
      { k: "altPhone", label: "Other number", type: "tel", half: true },
      { k: "type", label: "Type", type: "select", options: TYPES.map(v => [v, v || "— not set —"]) },
      { k: "address", label: "Address", type: "textarea", rows: 2 },
      { k: "notes", label: "Notes", type: "textarea", rows: 2 }
    ],
    values: cur || {},
    extra: cur ? `<div class="sec"><h3>Trips (${t.length})</h3><div class="list">${t.length ? t.sort((a, b) => b.from.localeCompare(a.from)).map(x => {
      const m = S.tripMoney(x.id); return `<div class="row"><span class="t">${esc(x.route)}</span><span class="s">${esc(window.Board.isoRange(x.from, x.to))}</span><span class="r ${m.balance > 0.5 ? "neg" : "pos"}">${m.balance > 0.5 ? money(m.balance) : "Paid"}</span></div>`;
    }).join("") : '<div class="empty">No trips yet.</div>'}</div></div>` : "",
    onSave: v => {
      if (!cur && S.findCustomer(v.name)) return "A customer with this name already exists.";
      if (cur) S.update("customers", id, S.diff(cur, v)); else S.create("customers", v);
    },
    onDelete: cur ? () => S.softDelete("customers", id) : null
  });
}

let q = "";
export const customers = {
  mount(el) {
    el.innerHTML = `<div class="vhead"><div><p class="eyebrow"><span class="dot"></span>People who travel with you</p><h2>Customers</h2></div>
      <div class="vtools"><input type="search" id="custSearch" placeholder="Search name or number…" aria-label="Search customers">
      <button class="btn btn-primary btn-sm" data-act="add">+ New customer</button></div></div><div class="list" data-slot="list"></div>`;
    $("#custSearch", el).addEventListener("input", e => { q = e.target.value.trim().toLowerCase(); this.render(); });
    el.addEventListener("click", e => {
      const b = e.target.closest("[data-act]"); if (!b) return;
      if (b.dataset.act === "add") customerForm("");
      if (b.dataset.act === "cust") customerForm(b.dataset.id);
    });
    this.el = el;
  },
  render() {
    let list = S.live("customers").sort((a, b) => a.name.localeCompare(b.name));
    if (q) list = list.filter(c => [c.name, c.phone, c.altPhone].join(" ").toLowerCase().includes(q));
    $('[data-slot="list"]', this.el).innerHTML = list.length ? list.map(c => {
      const t = tripsOf(c), due = t.reduce((s, x) => s + Math.max(0, S.tripMoney(x.id).balance), 0);
      return row({ t: c.name, s: [c.phone, c.type, t.length + " trip" + (t.length === 1 ? "" : "s")].filter(Boolean).join(" · "), r: due > 0.5 ? money(due) : "", rs: due > 0.5 ? "owes" : "", cls: "neg", act: "cust", id: c.id });
    }).join("") : empty("No customers yet. They are added automatically when you save a trip.");
  }
};
