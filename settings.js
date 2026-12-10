import * as S from "../store.js";
import * as B from "../backup.js";
import * as A from "../session.js";
import { $, esc, ymd, fmtDateTime, ago, fmtDate, money, download, toast } from "../util.js";
import { chip, openForm } from "./kit.js";
import { friendly } from "./gate.js";

let devices = {}, backups = [], busy = false;
const describe = it => {
  const d = it.doc;
  return ({
    trips: () => (d.customer || "Trip") + " · " + (d.route || ""), customers: () => d.name, payments: () => d.kind + " " + money(d.amount),
    expenses: () => d.category + " " + money(d.amount), people: () => d.name, drivers: () => d.name, documents: () => d.name
  }[it.coll] || (() => it.id))();
};
const LABEL = { trips: "Trip", customers: "Customer", payments: "Payment", expenses: "Expense", people: "Passenger", drivers: "Driver", documents: "Document" };

export const settings = {
  setDevices(d) { devices = d; if (this.el) this.renderDevices(); },
  setBackups(b) { backups = b; if (this.el) this.renderBackups(); },
  mount(el) {
    el.innerHTML = `<div class="vhead"><div><p class="eyebrow"><span class="dot"></span>Account and safety</p><h2>Settings</h2></div></div>
      <div class="block"><h3>Sync &amp; account</h3><div data-slot="sync"></div>
        <div class="drawer-actions" style="margin-top:12px"><button class="btn btn-sm" data-act="pw">Change password</button><button class="btn btn-danger btn-sm" data-act="logout">Log out this device</button></div></div>
      <div class="block"><h3>Devices</h3><p class="tiny">The same login works on up to ${A.MAX_DEVICES} devices. Log out a lost or unwanted device here.</p><div class="list" data-slot="devices"></div></div>
      <div class="block"><h3>Backups</h3><p class="tiny" data-slot="backupInfo"></p>
        <div class="drawer-actions" style="margin-bottom:12px"><button class="btn btn-primary btn-sm" data-act="backup">Back up now</button></div>
        <p class="form-msg" data-slot="backupMsg" role="status" style="color:var(--teal)"></p><div class="list" data-slot="backups"></div></div>
      <div class="block"><h3>Recycle bin</h3><p class="tiny">Deleted records wait here and can be restored.</p><div class="list" data-slot="trash"></div></div>
      <div class="block"><h3>Import from the old Mohana Trips app</h3>
        <p class="tiny">In the old app: Account → Share backup. Paste the text it produced here, or choose the saved file. Trips already in the cloud are skipped.</p>
        <form id="importForm" novalidate style="display:grid;gap:10px"><textarea name="text" rows="4" placeholder='{"trips":[…]}'></textarea>
        <input type="file" name="file" accept=".txt,.json,text/plain,application/json"><p class="form-msg" data-slot="importMsg" role="status"></p>
        <button class="btn btn-sm" type="submit">Import trips</button></form></div>
      <div class="block"><h3>Business information</h3><form id="bizForm" novalidate style="display:grid;gap:10px">
        <label>Business name<input name="businessName"></label><div class="two"><label>Phone<input name="phone" type="tel"></label><label>Email<input name="email" type="email"></label></div>
        <label>Address<textarea name="address" rows="2"></textarea></label><label>GST / MSME number<input name="registration"></label>
        <button class="btn btn-sm" type="submit">Save business information</button></form></div>`;
    el.addEventListener("click", e => this.click(e));
    el.addEventListener("input", e => { if (e.target.closest("#bizForm")) e.target.dataset.dirty = "1"; });
    $("#importForm", el).addEventListener("submit", e => { e.preventDefault(); this.doImport(e.target); });
    $("#bizForm", el).addEventListener("submit", e => {
      e.preventDefault();
      const f = e.target.elements, v = {};
      ["businessName", "phone", "email", "address", "registration"].forEach(k => { v[k] = f[k].value.trim(); f[k].dataset.dirty = ""; });
      S.saveSettings(v); toast("Business information saved");
    });
    this.el = el;
  },
  render() {
    const i = S.syncInfo(), u = A.currentUser();
    const lastBackup = backups[0];
    $('[data-slot="sync"]', this.el).innerHTML = `<p style="font-size:.9rem">Signed in as <b>${esc(u ? u.email : "")}</b> on <b>${esc(A.me.name)}</b></p>
      <p class="tiny">${esc({ synced: "Everything is saved in the cloud.", syncing: "Sending changes…", offline: "Offline: changes are saved on this phone and will sync when the internet returns. " + i.pending + " waiting.", connecting: "Connecting to the cloud…" }[i.state])}
      Last successful sync: ${esc(fmtDateTime(i.lastSync))}.</p>`;
    $('[data-slot="backupInfo"]', this.el).textContent = lastBackup
      ? "Last cloud backup: " + fmtDateTime(lastBackup.createdAt) + " (" + lastBackup.kind + "). A backup is also made automatically once a day."
      : "No backup yet. One is made automatically the first time the app opens each day, or press Back up now.";
    const biz = S.settings.value || {};
    ["businessName", "phone", "email", "address", "registration"].forEach(k => {
      const f = $("#bizForm", this.el).elements[k];
      if (f && !f.dataset.dirty && document.activeElement !== f) f.value = biz[k] || "";
    });
    this.renderDevices(); this.renderBackups(); this.renderTrash();
  },
  renderDevices() {
    const list = Object.entries(devices).sort((a, b) => (b[1].lastSeen || 0) - (a[1].lastSeen || 0));
    $('[data-slot="devices"]', this.el).innerHTML = `<p class="tiny">${list.length} of ${A.MAX_DEVICES} devices in use</p>` + list.map(([id, d]) =>
      `<div class="row"><span class="t">${id === A.deviceId ? chip("This device") : ""}${esc(d.name)}</span><span class="s">Last active ${esc(ago(d.lastSeen))} · added ${esc(fmtDate(ymd(new Date(d.addedAt || Date.now()))))}</span>
       <span class="r">${id === A.deviceId ? "" : `<button class="btn btn-danger btn-sm" data-act="rmdev" data-id="${esc(id)}">Log out</button>`}</span></div>`).join("");
  },
  renderBackups() {
    if (!this.el) return;
    $('[data-slot="backups"]', this.el).innerHTML = backups.length ? backups.slice(0, 30).map(b => {
      const c = b.counts || {};
      return `<div class="row"><span class="t">${chip(b.kind, b.kind === "pre-restore" ? "warn" : "")}${esc(fmtDateTime(b.createdAt))}</span>
        <span class="s">${esc(c.trips || 0)} trips · ${esc(c.customers || 0)} customers · ${esc(c.payments || 0)} payments · ${esc(c.expenses || 0)} expenses · ${Math.max(1, Math.round((b.bytes || 0) / 1024))} KB${b.by ? " · " + esc(b.by) : ""}</span>
        <span class="r"><button class="btn btn-sm" data-act="restore" data-id="${esc(b.id)}">Restore</button> <button class="btn btn-ghost btn-sm" data-act="dl" data-id="${esc(b.id)}">Download</button></span></div>`;
    }).join("") : '<div class="empty">Backup history will appear here.</div>';
    const info = $('[data-slot="backupInfo"]', this.el), last = backups[0];
    if (info && last) info.textContent = "Last cloud backup: " + fmtDateTime(last.createdAt) + " (" + last.kind + "). A backup is also made automatically once a day.";
  },
  renderTrash() {
    const items = S.trashItems();
    $('[data-slot="trash"]', this.el).innerHTML = items.length ? items.map(it =>
      `<div class="row"><span class="t">${chip(LABEL[it.coll])}${esc(describe(it))}</span><span class="s">Deleted ${esc(fmtDateTime(it.doc.deletedAt))}</span>
       <span class="r"><button class="btn btn-sm" data-act="undo" data-c="${it.coll}" data-id="${esc(it.id)}">Restore</button> <button class="btn btn-danger btn-sm" data-act="purge" data-c="${it.coll}" data-id="${esc(it.id)}">Delete forever</button></span></div>`).join("")
      : '<div class="empty">Nothing in the recycle bin.</div>';
  },
  async click(e) {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const act = b.dataset.act, id = b.dataset.id, msg = $('[data-slot="backupMsg"]', this.el);
    try {
      if (act === "logout") A.logout();
      if (act === "pw") openForm({
        title: "Change password", kicker: "Account", submit: "Change password",
        fields: [{ k: "cur", label: "Current password", type: "password", req: true }, { k: "next", label: "New password (6 or more characters)", type: "password", req: true }],
        onSave: async v => { if (v.next.length < 6) return "Use at least 6 characters."; try { await A.changePassword(v.cur, v.next); toast("Password changed"); } catch (x) { return friendly(x); } }
      });
      if (act === "rmdev" && confirm("Log out this device? It will be signed out the next time it is online.")) { await A.removeDevice(id); toast("Device logged out"); }
      if (act === "undo") { S.restore(b.dataset.c, id); toast("Restored"); }
      if (act === "purge" && confirm("Delete this forever? This cannot be undone.")) S.purge(b.dataset.c, id);
      if (act === "backup" && !busy) {
        busy = true; msg.textContent = "Backing up…";
        try { await B.createBackup("manual"); msg.textContent = "Backup saved."; } catch (x) { msg.style.color = "var(--red)"; msg.textContent = x.message; }
        busy = false;
      }
      if (act === "dl") { const bk = backups.find(x => x.id === id); const snap = await B.loadBackup(bk); download("mohana-backup-" + ymd(new Date(bk.createdAt)) + ".json", JSON.stringify(snap), "application/json"); }
      if (act === "restore" && !busy) {
        const bk = backups.find(x => x.id === id), c = bk.counts || {};
        if (!confirm("Restore the backup from " + fmtDateTime(bk.createdAt) + "?\n\nIt has " + (c.trips || 0) + " trips, " + (c.customers || 0) + " customers and " + (c.payments || 0) + " payments.\nEverything on all devices will go back to that state. Anything added since then moves to the recycle bin, and a safety backup of the current data is made first.")) return;
        busy = true; msg.style.color = "var(--teal)"; msg.textContent = "Reading backup…";
        try {
          const snap = await B.loadBackup(bk);
          await B.restoreBackup(snap, (d, t) => { msg.textContent = "Restoring… " + d + " of " + t; });
          msg.textContent = "Restore finished. All devices now show the restored data.";
        } catch (x) { msg.style.color = "var(--red)"; msg.textContent = x.message; }
        busy = false;
      }
    } catch (x) { toast(friendly(x)); }
  },
  async doImport(form) {
    const msg = $('[data-slot="importMsg"]', this.el);
    msg.style.color = "var(--red)";
    try {
      let text = form.elements.text.value.trim();
      const file = form.elements.file.files[0];
      if (!text && file) text = await file.text();
      if (!text) { msg.textContent = "Paste the backup text or choose the file."; return; }
      let raw; try { raw = JSON.parse(text); } catch (x) { msg.textContent = "That is not a complete backup text. Copy all of it, from { to }."; return; }
      const list = Array.isArray(raw) ? raw : raw.trips;
      if (!Array.isArray(list)) { msg.textContent = "No trips found in that text."; return; }
      const accepted = [], skipped = [];
      let dupes = 0;
      const existing = S.live("trips");
      list.forEach((t, i) => {
        const id = String(t.id || ""), rec = {
          id: id || undefined, unit: t.unit, from: t.from, to: t.to, customer: String(t.customer || "").trim(), route: String(t.route || "").trim(),
          pax: Number(t.pax), phone: String(t.phone || ""), note: String(t.note || ""), status: t.status === "Tentative" ? "Tentative" : "Confirmed"
        };
        if (id && S.data.trips.has(id)) { dupes++; return; }
        const err = window.Board.checkTrip(rec, existing.concat(accepted), null);
        if (err) { skipped.push("Trip " + (i + 1) + " (" + (rec.customer || "?") + "): " + err); return; }
        if (!rec.id) rec.id = crypto.randomUUID();
        accepted.push(rec);
      });
      if (accepted.length) S.importTrips(accepted);
      msg.style.color = "var(--teal)";
      msg.innerHTML = esc("Imported " + accepted.length + " trip" + (accepted.length === 1 ? "" : "s") + (dupes ? ", skipped " + dupes + " already in the cloud" : "") + ".") +
        (skipped.length ? '<br><span style="color:var(--red)">Could not import:<br>' + skipped.map(esc).join("<br>") + "</span>" : "");
      if (accepted.length) form.reset();
    } catch (x) { msg.textContent = x.message; }
  }
};
