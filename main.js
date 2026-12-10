import { configured, auth } from "./fb.js";
import * as S from "./store.js";
import * as A from "./session.js";
import * as B from "./backup.js";
import * as G from "./ui/gate.js";
import * as shell from "./ui/shell.js";
import { settings } from "./ui/settings.js";
import { initPanel, panelLive } from "./ui/kit.js";
import { openTripFile } from "./ui/tripfile.js";
import { toast } from "./util.js";

// the schedule board (inline script in index.html) calls these
window.Cloud = {
  saveTrip: S.saveTrip, deleteTrip: S.deleteTrip, tripMoney: S.tripMoney, findCustomer: S.findCustomer, openTripFile
};

let entering = false, started = false, sigs = {}, dailyTried = false;

function showLogin(message = "") {
  G.login({ message, onLogin: (e, p) => A.login(e, p), onReset: e => A.resetEmail(e) });
}

async function enter() {
  if (entering || started) return;
  entering = true;
  G.busy("Checking this device…");
  try {
    await A.registerDevice();
  } catch (e) {
    entering = false;
    if (e.code === "device-limit") {
      return G.limit({
        devices: e.devices,
        onRemove: async id => { await A.removeDevice(id); enter(); },
        onCancel: () => A.wipeLocalAndReload()
      });
    }
    if (e.code === "permission-denied") {
      return G.problem({ title: "This account is not allowed", text: "Log in with the Mohana Travels owner account.", onLogout: () => A.wipeLocalAndReload() });
    }
    if (!A.wasRegistered()) {
      return G.problem({ title: "Cannot reach the cloud", text: "The first sign-in on a device needs the internet. Check the connection and try again.", onRetry: enter, onLogout: () => A.wipeLocalAndReload() });
    }
    // registered before and now offline: carry on with the saved copy on this phone
  }
  entering = false;
  start();
}

function start() {
  started = true;
  S.setActor(A.me.name);
  document.body.dataset.auth = "in";
  initPanel();
  shell.init();
  S.onFatal(e => {
    if (e && e.code === "permission-denied") G.problem({ title: "This account is not allowed", text: "The cloud refused access. Log in with the Mohana Travels owner account.", onLogout: () => A.wipeLocalAndReload() });
  });
  S.subscribe(onData);
  S.start();
  A.watchDevices(d => settings.setDevices(d), () => {
    alert("This device was logged out from another device.");
    A.wipeLocalAndReload();
  });
  B.watchBackups(list => { settings.setBackups(list); shell.setLastBackup(list[0] ? list[0].createdAt : 0); });
  setInterval(A.heartbeat, 5 * 60e3);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) A.heartbeat(); });
  A.heartbeat();
}

const sig = (k, v) => { const s = JSON.stringify(v); if (sigs[k] === s) return false; sigs[k] = s; return true; };
function onData() {
  const B2 = window.Board;
  const trips = S.live("trips");
  if (sig("trips", trips.map(t => [t.id, t.rev]))) B2.setTrips(trips);
  const drivers = S.live("drivers");
  if (sig("drivers", drivers.map(d => [d.id, d.rev]))) B2.setDrivers(drivers);
  const cust = S.live("customers");
  if (sig("cust", cust.map(c => [c.id, c.rev]))) B2.setCustomers(cust);
  const regs = S.settings.value.vehicleRegs;
  if (sig("regs", regs || {})) B2.setRegs(regs || {});
  shell.updatePill();
  shell.renderCurrent();
  if (panelLive) panelLive();
  if (!dailyTried && S.isReady()) { dailyTried = true; B.maybeDailyBackup().then(id => { if (id) toast("Daily cloud backup saved"); }); }
}

if (!configured) {
  G.notConfigured();
} else {
  G.busy("Starting…");
  A.onAuth(user => { if (user) enter(); else if (!started) showLogin(); });
}

// lets the app open with no internet (the page itself is cached; the data comes from Firestore's offline copy)
if ("serviceWorker" in navigator && location.protocol !== "file:") {
  addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}
