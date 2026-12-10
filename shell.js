// Section tabs, view switching and the sync status pill.
import { $, $$, fmtTime, fmtDateTime } from "../util.js";
import * as S from "../store.js";
import { trips } from "./trips.js";
import { customers } from "./customers.js";
import { payments } from "./payments.js";
import { expenses } from "./expenses.js";
import { reports } from "./reports.js";
import { fleet } from "./fleet.js";
import { documents } from "./documents.js";
import { settings } from "./settings.js";

const VIEWS = { trips, customers, payments, expenses, reports, fleet, documents, settings };
const TABS = [["schedule", "Schedule"], ["trips", "Trips"], ["customers", "Customers"], ["payments", "Payments"], ["expenses", "Expenses"], ["reports", "Reports"], ["fleet", "Fleet & drivers"], ["documents", "Documents"], ["settings", "Settings"]];
export let current = "schedule";
let lastBackupAt = 0;
export const setLastBackup = ms => { lastBackupAt = ms; updatePill(); };

export function init() {
  $("#tabs").innerHTML = TABS.map(([k, l]) => `<button type="button" data-v="${k}">${l}</button>`).join("");
  $("#tabs").addEventListener("click", e => { const b = e.target.closest("[data-v]"); if (b) show(b.dataset.v); });
  Object.entries(VIEWS).forEach(([k, v]) => v.mount($("#view-" + k)));
  $("#syncPill").addEventListener("click", () => show("settings"));
  addEventListener("online", updatePill); addEventListener("offline", updatePill);
  let start = "schedule"; try { start = sessionStorage.getItem("mt-view") || "schedule"; } catch (e) { /* ignore */ }
  show(TABS.some(t => t[0] === start) ? start : "schedule");
}

export function show(name) {
  current = name;
  document.body.dataset.view = name;
  $("#view-schedule").hidden = name !== "schedule";
  Object.keys(VIEWS).forEach(k => { $("#view-" + k).hidden = k !== name; });
  $$("#tabs button").forEach(b => {
    b.setAttribute("aria-current", b.dataset.v === name ? "page" : "false");
    if (b.dataset.v === name && b.scrollIntoView) b.scrollIntoView({ inline: "center", block: "nearest" });
  });
  try { sessionStorage.setItem("mt-view", name); } catch (e) { /* ignore */ }
  renderCurrent();
  scrollTo(0, 0);
}
export function renderCurrent() { if (VIEWS[current]) VIEWS[current].render(); }

export function updatePill() {
  const i = S.syncInfo(), p = $("#syncPill");
  p.dataset.state = i.state;
  const label = {
    synced: "Synced" + (i.lastSync ? " · " + fmtTime(i.lastSync) : ""),
    syncing: "Syncing…",
    offline: i.pending ? "Offline · " + i.pending + " waiting" : "Offline",
    connecting: "Connecting…"
  }[i.state];
  p.lastElementChild.textContent = label;
  p.title = "Last successful sync: " + fmtDateTime(i.lastSync) + "\nLast cloud backup: " + fmtDateTime(lastBackupAt) + "\nTap for details";
}
