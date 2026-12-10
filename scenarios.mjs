import { start, login, waitIn, setOffline } from "./harness.mjs";
const results = [];
const check = (name, ok, extra = "") => { results.push([ok, name]); console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + extra)); };
const day = n => { const d = new Date(Date.now() + n * 864e5), p = x => String(x).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const h = await start();

async function signIn(id) { const p = await h.device(id); await login(p); await waitIn(p); await p.waitForTimeout(500); return p; }
async function tab(p, name) { await p.click(`#tabs button:has-text("${name}")`); await p.waitForTimeout(150); }
const text = (p, sel) => p.textContent(sel);
async function addTrip(p, t) {
  await tab(p, "Trips");
  await p.click('#view-trips [data-act=new]');
  await p.waitForSelector("#drawer:not([hidden])");
  await p.selectOption("#bVehicle", t.unit || "b54-1");
  await p.fill("#bFrom", t.from); await p.fill("#bTo", t.to || t.from);
  await p.fill("#bCustomer", t.customer); await p.fill("#bDest", t.route || "Puducherry → Ooty");
  await p.fill("#bPax", String(t.pax || 40)); await p.fill("#bPhone", t.phone || "9876543210");
  if (t.price != null) await p.fill("#bPrice", String(t.price));
  if (t.advance) await p.fill("#bAdvance", String(t.advance));
  if (t.itin) await p.fill("#bItin", t.itin);
  await p.click("#bSubmit");
  await p.waitForSelector("#drawer", { state: "hidden" });
}
const tripsText = async p => { await tab(p, "Trips"); return text(p, "#view-trips"); };

// ---- 1. login / wrong password / four devices see the same data
const bad = await h.device("dx"); await bad.waitForSelector("#gateForm");
await login(bad, "owner@test.com", "wrong"); await bad.waitForTimeout(300);
check("wrong password is refused", /Wrong email or password/.test(await text(bad, "#gateBody")));
await bad.fill("#gateForm [name=password]", "pw123456"); await bad.click("#gateForm button[type=submit]"); await waitIn(bad);
const p1 = bad; // device dx acts as phone 1
const p2 = await signIn("d2"), p3 = await signIn("d3"), p4 = await signIn("d4");
check("four devices signed in with one account", true);

// ---- 2. add on phone 1 -> appears on 2,3,4 (trip, customer, advance payment)
await addTrip(p1, { customer: "Sengundhar School", from: day(10), to: day(12), price: 500, pax: 40, advance: 5000, itin: "Day 1 Ooty" });
await sleep(400);
for (const [n, p] of [[2, p2], [3, p3], [4, p4]]) check(`trip added on phone 1 shows on phone ${n}`, /Sengundhar School/.test(await tripsText(p)));
await tab(p2, "Customers"); check("customer record was created automatically", /Sengundhar School/.test(await text(p2, "#view-customers")));
await tab(p3, "Payments"); check("advance payment recorded and balance due shown (20,000 total, 5,000 paid)", /₹15,000/.test(await text(p3, "#view-payments")), await text(p3, "#view-payments"));

// board shows it
await tab(p4, "Schedule"); await p4.waitForTimeout(200);
check("schedule board on phone 4 shows the booked trip", (await p4.$$(".cell.booked, .cell.b, .cell[data-trip], [data-trip]")).length > 0);

// ---- 3. edit on phone 2 -> others update
await tab(p2, "Trips"); await p2.click('#view-trips [data-act=trip]'); await p2.waitForSelector("#panel:not([hidden])");
await p2.click('#panel [data-a=edit]'); await p2.waitForSelector("#drawer:not([hidden])");
await p2.fill("#bPhone", "9000000001"); await p2.click("#bSubmit"); await p2.waitForSelector("#drawer", { state: "hidden" });
await sleep(400);
await tab(p1, "Trips"); await p1.click('#view-trips [data-act=trip]'); await p1.waitForSelector("#panel:not([hidden])");
check("edit on phone 2 reaches phone 1", /9000000001/.test(await text(p1, "#panelBody")));
await p1.click("#panelClose");

// ---- 4. payments, refund validation, trip file totals
await p1.click('#view-trips [data-act=trip]'); await p1.waitForSelector("#panel:not([hidden])");
await p1.click('#panel [data-a=pay]'); await p1.waitForSelector("#panel form");
await p1.selectOption('#panel [name=kind]', "Refund"); await p1.fill('#panel [name=amount]', "99999"); await p1.click('#panel button[type=submit]');
check("refund larger than received is refused", /more than/.test(await text(p1, "#panel .form-msg")));
await p1.selectOption('#panel [name=kind]', "Payment"); await p1.fill('#panel [name=amount]', "15000"); await p1.click('#panel button[type=submit]');
await sleep(400);
const tf = await text(p1, "#panelBody");
check("trip file shows fully paid (balance ₹0)", /₹0/.test(tf) && /₹20,000/.test(tf), tf.slice(0, 300));
await p1.click('#panel [data-a=exp]'); await p1.waitForSelector("#panel form");
await p1.selectOption('#panel [name=category]', "Jeep safari"); await p1.fill('#panel [name=amount]', "3000"); await p1.click('#panel button[type=submit]');
await sleep(400);
check("expense (jeep safari) shows in trip file with profit ₹17,000", /Jeep safari/.test(await text(p1, "#panelBody")) && /₹17,000/.test(await text(p1, "#panelBody")));
await p1.click('#panel [data-a=ppl]'); await p1.waitForSelector("#panel form");
await p1.fill('#panel [name=bulk]', "Anitha\nKarthik\nMeena"); await p1.click('#panel button[type=submit]'); await sleep(400);
check("students added in bulk (3)", /Students & staff \(3\)/.test(await text(p1, "#panelBody")));
await p1.click("#panelClose");
await tab(p3, "Reports"); await sleep(200);
check("report on phone 3 sees the money (received ₹20,000, expenses ₹3,000)", /₹20,000/.test(await text(p3, "#view-reports")) && /₹3,000/.test(await text(p3, "#view-reports")));

// ---- 5. delete on phone 3 -> gone on 1; recycle bin restore
await tab(p3, "Trips"); await p3.click('#view-trips [data-act=trip]'); await p3.waitForSelector("#panel:not([hidden])");
await p3.click('#panel [data-a=edit]'); await p3.waitForSelector("#drawer:not([hidden])");
p3.once("dialog", d => d.accept()); await p3.click("#deleteTrip"); await sleep(500);
check("deleted trip disappears on phone 1", !/Sengundhar/.test(await tripsText(p1)));
await tab(p1, "Payments"); check("its payments no longer count", !/Sengundhar/.test(await text(p1, "#view-payments")));
await tab(p2, "Settings"); check("trip is in recycle bin", /Sengundhar/.test(await text(p2, "#view-settings")));
await p2.click('#view-settings [data-act=undo]'); await sleep(500);
check("restoring brings the trip back on phone 4 with its payments", /Sengundhar/.test(await tripsText(p4)));
await tab(p4, "Reports"); check("restored trip money is back", /₹20,000/.test(await text(p4, "#view-reports")));

// ---- 6. conflict detection: same field vs different fields
const open = async p => { await tab(p, "Trips"); await p.click('#view-trips [data-act=trip]'); await p.waitForSelector("#panel:not([hidden])"); await p.click('#panel [data-a=edit]'); await p.waitForSelector("#drawer:not([hidden])"); };
await open(p1); await open(p2);
await p2.fill("#bNote", "from phone 2"); await p2.click("#bSubmit"); await p2.waitForSelector("#drawer", { state: "hidden" }); await sleep(400);
await p1.fill("#bFood", "veg meals"); await p1.click("#bSubmit"); await p1.waitForSelector("#drawer", { state: "hidden" }); await sleep(400);
await open(p3);
check("edits to different fields both survive", (await p3.inputValue("#bNote")) === "from phone 2" && (await p3.inputValue("#bFood")) === "veg meals");
await p3.click("#closeDrawer");
await open(p1); await open(p2);
await p2.fill("#bNote", "second value"); await p2.click("#bSubmit"); await p2.waitForSelector("#drawer", { state: "hidden" }); await sleep(400);
await p1.fill("#bNote", "stale value"); await p1.click("#bSubmit"); await sleep(300);
check("stale edit of the same field is blocked with a warning", /Another device changed this trip/.test(await text(p1, "#bError")) && !(await p1.isHidden("#drawer")));
await p1.click("#bSubmit"); await p1.waitForSelector("#drawer", { state: "hidden" });
check("'Overwrite anyway' then saves", true);
await sleep(300);

// ---- 7. offline: queue, then sync, no duplicates
await setOffline(p1, true); await p1.waitForTimeout(200);
await addTrip(p1, { customer: "Offline Travellers", from: day(20), pax: 20, unit: "b40-1" });
await sleep(300);
check("offline trip visible on the offline phone", /Offline Travellers/.test(await tripsText(p1)));
check("offline pill counts waiting changes", /waiting/.test(await text(p1, "#syncPill")), await text(p1, "#syncPill"));
check("other phones do not see it yet", !/Offline Travellers/.test(await tripsText(p2)));
await setOffline(p1, false); await sleep(900);
check("after reconnect phone 2 sees it", /Offline Travellers/.test(await tripsText(p2)));
const cnt = (await tripsText(p3)).split("Offline Travellers").length - 1;
check("exactly one copy (no duplicates)", cnt === 1, String(cnt));
check("pill returns to Synced", /Synced/.test(await text(p1, "#syncPill")), await text(p1, "#syncPill"));

// double booking from two offline phones is flagged
await setOffline(p1, true); await setOffline(p2, true);
await addTrip(p1, { customer: "Clash A", from: day(40), unit: "c5-1", pax: 4 });
await addTrip(p2, { customer: "Clash B", from: day(40), unit: "c5-1", pax: 4 });
await setOffline(p1, false); await setOffline(p2, false); await sleep(1200);
await tab(p3, "Schedule");
check("double booking made on two offline phones is flagged", !(await p3.isHidden("#clashBanner")) && /Clash/.test(await text(p3, "#clashBanner")));

// ---- 8. devices: limit, remote logout
const p5 = await h.device("d5"); await login(p5); await p5.waitForSelector("#gateBody li", { timeout: 8000 });
check("5th device is stopped at the 4-device limit", /4 devices are already signed in/.test(await text(p5, "#gateBody")));
await tab(p2, "Settings"); await sleep(200);
check("settings lists 4 of 4 devices", /4 of 4 devices/.test(await text(p2, "#view-settings")));

// remove an OTHER device from phone 2's settings; the removed phone is signed out, phone 5 can now join
const target = await p2.$$eval('#view-settings [data-act=rmdev]', bs => bs.map(b => b.dataset.id));
p2.once("dialog", d => d.accept());
await p2.click(`#view-settings [data-act=rmdev][data-id="${target.find(x => x !== "d2")}"]`);
await sleep(900);
const gone = [p1, p3, p4].filter(p => true);
let loggedOut = 0;
for (const p of [p1, p3, p4]) { try { await p.waitForFunction(() => document.body.dataset.auth !== "in", null, { timeout: 1500 }); loggedOut++; } catch (e) { /* still in */ } }
check("exactly one device was logged out remotely", loggedOut === 1, String(loggedOut));
await p5.click("#gateBody button[data-id]").catch(() => {});
await p5.close();


// ---- 9. backup, change data, restore
const stillIn = []; for (const p of [p1, p3, p4]) if (await p.evaluate(() => document.body.dataset.auth) === "in") stillIn.push(p);
const pA = p2;
await tab(pA, "Settings");
await pA.click('#view-settings [data-act=backup]'); await sleep(700);
check("manual backup appears in history", /manual/.test(await text(pA, '[data-slot=backups]')), await text(pA, '[data-slot=backups]'));
check("backup info shows last backup time", /Last cloud backup/.test(await text(pA, '[data-slot=backupInfo]')));
await addTrip(pA, { customer: "After Backup Ltd", from: day(80), unit: "b28-1", pax: 20 });
await sleep(300);
await tab(pA, "Settings");
const manualId = await pA.$$eval('#view-settings [data-act=restore]', bs => bs.map(b => b.closest(".row").textContent.includes("manual") ? b.dataset.id : null).find(Boolean));
pA.once("dialog", d => d.accept());
await pA.click(`#view-settings [data-act=restore][data-id="${manualId}"]`); await sleep(1500);
check("restore finished message", /Restore finished/.test(await text(pA, '[data-slot=backupMsg]')), await text(pA, '[data-slot=backupMsg]'));
check("data added after the backup is gone from trips", !/After Backup Ltd/.test(await tripsText(pA)));
check("data from before the backup is intact", /Sengundhar School/.test(await tripsText(pA)) && /Offline Travellers/.test(await tripsText(pA)));
await tab(pA, "Settings");
check("it went to the recycle bin, not erased", /After Backup Ltd/.test(await text(pA, '[data-slot=trash]')));
check("a safety (pre-restore) backup was made", /pre-restore/.test(await text(pA, '[data-slot=backups]')));
if (stillIn[0]) check("restore shows on another phone", !/After Backup Ltd/.test(await tripsText(stillIn[0])));

// ---- 10. documents
await tab(pA, "Documents"); await pA.click('#view-documents [data-act=add]'); await pA.waitForSelector("#panel form");
await pA.setInputFiles('#panel [name=file]', { name: "agreement.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 test") });
await pA.selectOption('#panel [name=kind]', "Agreement"); await pA.click('#panel button[type=submit]'); await sleep(700);
check("uploaded document is listed", /agreement\.pdf/.test(await text(pA, "#view-documents")));
check("file is in cloud storage", [...h.files.keys()].some(k => k.startsWith("documents/") && k.endsWith("agreement.pdf")));
await pA.click('#view-documents [data-act=doc]'); await pA.waitForSelector("#panel form"); await sleep(300);
check("document opens via a download link", /^data:application\/pdf/.test(await pA.getAttribute("#docOpen", "href") || ""));
await pA.click("#panelClose");

// ---- 11. import from the old APK's backup text
await tab(pA, "Settings");
const old = JSON.stringify({ trips: [
  { id: "old-1", unit: "c7-1", from: day(60), to: day(62), customer: "Old Customer One", route: "Pondy → Chennai", pax: 5, phone: "9111111111", note: "", status: "Confirmed" },
  { id: "old-2", unit: "c7-1", from: day(61), to: day(63), customer: "Clashing Old", route: "x", pax: 5, phone: "9", status: "Confirmed" },
  { id: "old-3", unit: "b54-1", from: day(70), to: day(71), customer: "Old Customer Two", route: "Pondy → Madurai", pax: 50, phone: "9222222222", status: "Tentative" } ] });
await pA.fill("#importForm [name=text]", old); await pA.click("#importForm button[type=submit]"); await sleep(600);
const im = await text(pA, '[data-slot=importMsg]');
check("old-app import: 2 imported, 1 clash reported", /Imported 2 trips/.test(im) && /Clashing Old/.test(im), im);
await pA.fill("#importForm [name=text]", old); await pA.click("#importForm button[type=submit]"); await sleep(600);
check("importing twice does not duplicate", /Imported 0 trips, skipped 2/.test(await text(pA, '[data-slot=importMsg]')), await text(pA, '[data-slot=importMsg]'));
check("imported trips show up", /Old Customer Two/.test(await tripsText(pA)));

// ---- 12. change password, log out, sign in on a NEW phone and get everything back
await tab(pA, "Settings"); await pA.click('#view-settings [data-act=pw]'); await pA.waitForSelector("#panel form");
await pA.fill('#panel [name=cur]', "pw123456"); await pA.fill('#panel [name=next]', "newpass99"); await pA.click('#panel button[type=submit]'); await sleep(400);
check("password changed", (await h.api.login("owner@test.com", "newpass99")).ok);
await tab(pA, "Settings");
await pA.click('#view-settings [data-act=logout]'); await pA.waitForSelector("#gateForm", { timeout: 8000 });
check("log out returns to the login screen", true);
const pN = await h.device("new-phone"); await login(pN, "owner@test.com", "newpass99"); await waitIn(pN); await pN.waitForTimeout(600);
const all = await tripsText(pN);
check("new phone downloads all trips after login", ["Sengundhar School", "Offline Travellers", "Old Customer One"].every(x => all.includes(x)));
await tab(pN, "Payments"); check("new phone has payments & balances", /received this month/.test(await text(pN, "#view-payments")));
await tab(pN, "Documents"); check("new phone has the documents", /agreement\.pdf/.test(await text(pN, "#view-documents")));
await tab(pN, "Settings"); check("log out freed this phone's slot (4 of 4 or fewer)", /[1-4] of 4 devices/.test(await text(pN, "#view-settings")));

console.log("\nerrors:", h.errors);
const failed = results.filter(r => !r[0]);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
await h.close();
process.exit(failed.length ? 1 : 0);
