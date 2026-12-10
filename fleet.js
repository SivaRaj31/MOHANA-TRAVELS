import * as S from "../store.js";
import { $, esc } from "../util.js";
import { openForm, row, empty } from "./kit.js";

function driverForm(id) {
  const cur = id ? S.get("drivers", id) : null;
  openForm({
    title: cur ? cur.name : "New driver", kicker: "Driver",
    fields: [
      { k: "name", label: "Name", type: "text", req: true },
      { k: "phone", label: "Phone", type: "tel", half: true },
      { k: "licence", label: "Licence number", type: "text", half: true },
      { k: "notes", label: "Notes", type: "textarea", rows: 2 }
    ],
    values: cur || {},
    onSave: v => { if (cur) S.update("drivers", id, S.diff(cur, v)); else S.create("drivers", v); },
    onDelete: cur ? () => S.softDelete("drivers", id) : null
  });
}
function vehicleForm(unitId) {
  const u = window.Board.unitById(unitId);
  openForm({
    title: u.label, kicker: u.seats + " seats · " + u.kind,
    fields: [{ k: "reg", label: "Registration number", type: "text", ph: "e.g. AD 9997" }],
    values: { reg: u.reg },
    onSave: v => {
      const regs = { ...(S.settings.value.vehicleRegs || {}) };
      regs[unitId] = v.reg;
      S.saveSettings({ vehicleRegs: regs });
    }
  });
}
export const fleet = {
  mount(el) {
    el.innerHTML = `<div class="vhead"><div><p class="eyebrow"><span class="dot"></span>Vehicles and people</p><h2>Fleet &amp; drivers</h2></div></div>
      <div class="block"><h3>Vehicles</h3><p class="tiny">Tap a vehicle to change its registration number.</p><div class="list" data-slot="vehicles"></div></div>
      <div class="vhead"><h2 style="font-size:1.4rem">Drivers</h2><button class="btn btn-primary btn-sm" data-act="add">+ New driver</button></div>
      <div class="list" data-slot="drivers"></div>`;
    el.addEventListener("click", e => {
      const b = e.target.closest("[data-act]"); if (!b) return;
      if (b.dataset.act === "add") driverForm("");
      if (b.dataset.act === "drv") driverForm(b.dataset.id);
      if (b.dataset.act === "veh") vehicleForm(b.dataset.id);
    });
    this.el = el;
  },
  render() {
    $('[data-slot="vehicles"]', this.el).innerHTML = window.Board.UNITS.map(u => row({ t: u.label, s: u.kind + " · " + u.seats + " seats", r: u.reg || "add reg. no.", act: "veh", id: u.id })).join("");
    const d = S.live("drivers").sort((a, b) => a.name.localeCompare(b.name));
    $('[data-slot="drivers"]', this.el).innerHTML = d.length ? d.map(x => row({ t: x.name, s: [x.phone, x.licence && "Licence " + x.licence].filter(Boolean).join(" · "), act: "drv", id: x.id })).join("") : empty("No drivers added yet.");
  }
};
