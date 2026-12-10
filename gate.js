// The sign-in screen and the "this device is not allowed" screens.
import { $, esc, fmtDateTime } from "../util.js";
import { MAX_DEVICES } from "../session.js";

const box = () => $("#gateBody");
export function busy(text) { document.body.dataset.auth = "out"; box().innerHTML = `<p class="tiny">${esc(text)}</p>`; show(); }
function show() { document.body.dataset.auth = document.body.dataset.auth === "in" ? "in" : "out"; }

export function notConfigured() {
  document.body.dataset.auth = "out";
  box().innerHTML = `<p><b>Cloud setup is not finished.</b></p>
    <p class="tiny">Open <code>firebase-config.js</code> and paste your Firebase web app settings (see README, step 2). Then reload this page.</p>`;
}

export function login({ message = "", onLogin, onReset }) {
  document.body.dataset.auth = "out";
  box().innerHTML = `<form id="gateForm" novalidate>
      <label>Email<input type="email" name="email" autocomplete="username" required></label>
      <label>Password<input type="password" name="password" autocomplete="current-password" required></label>
      <p class="form-msg" role="alert">${esc(message)}</p>
      <button class="btn btn-primary" type="submit">Log in</button>
      <button class="btn btn-ghost" type="button" id="gateForgot">Forgot password?</button>
    </form>
    <p class="tiny">Use the same login on up to ${MAX_DEVICES} devices. Everything you add is saved to the cloud.</p>`;
  const form = $("#gateForm"), msg = form.querySelector(".form-msg");
  form.addEventListener("submit", async e => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    const btn = form.querySelector("button[type=submit]"); btn.disabled = true; msg.textContent = "";
    try { await onLogin(form.email.value, form.password.value); }
    catch (x) { msg.textContent = friendly(x); btn.disabled = false; }
  });
  $("#gateForgot").addEventListener("click", async () => {
    if (!form.email.value) { msg.textContent = "Type your email first, then tap Forgot password."; return; }
    try { await onReset(form.email.value); msg.style.color = "var(--teal)"; msg.textContent = "Password reset email sent. Check your inbox."; }
    catch (x) { msg.style.color = ""; msg.textContent = friendly(x); }
  });
}

export function limit({ devices, onRemove, onCancel }) {
  document.body.dataset.auth = "out";
  const list = Object.entries(devices).sort((a, b) => (b[1].lastSeen || 0) - (a[1].lastSeen || 0));
  box().innerHTML = `<p><b>${MAX_DEVICES} devices are already signed in.</b></p>
    <p class="tiny">Remove one (for example a lost or old phone) to use this device.</p>
    <ul>${list.map(([id, d]) => `<li><span>${esc(d.name)}<small>Last active ${esc(fmtDateTime(d.lastSeen))}</small></span><button class="btn btn-danger btn-sm" data-id="${esc(id)}">Remove</button></li>`).join("")}</ul>
    <p class="form-msg" role="alert"></p>
    <button class="btn btn-ghost" id="gateCancel">Log out</button>`;
  box().addEventListener("click", async e => {
    const b = e.target.closest("button[data-id]");
    if (b) { b.disabled = true; try { await onRemove(b.dataset.id); } catch (x) { box().querySelector(".form-msg").textContent = friendly(x); b.disabled = false; } }
    if (e.target.id === "gateCancel") onCancel();
  });
}

export function problem({ title, text, onRetry, onLogout }) {
  document.body.dataset.auth = "out";
  box().innerHTML = `<p><b>${esc(title)}</b></p><p class="tiny">${esc(text)}</p>
    ${onRetry ? '<button class="btn btn-primary" id="gateRetry">Try again</button>' : ""}
    ${onLogout ? '<button class="btn btn-ghost" id="gateOut">Log out</button>' : ""}`;
  if (onRetry) $("#gateRetry").addEventListener("click", onRetry);
  if (onLogout) $("#gateOut").addEventListener("click", onLogout);
}

export function friendly(e) {
  const c = (e && e.code) || "";
  if (/invalid-credential|wrong-password|user-not-found|invalid-email/.test(c)) return "Wrong email or password.";
  if (/too-many-requests/.test(c)) return "Too many attempts. Wait a few minutes or reset the password.";
  if (/network|unavailable/.test(c)) return "No internet connection. Connect and try again.";
  if (/permission-denied/.test(c)) return "This account is not allowed to use Mohana Travels.";
  if (/requires-recent-login/.test(c)) return "Please log out and log in again, then retry.";
  if (/weak-password/.test(c)) return "Choose a stronger password (6+ characters).";
  return (e && e.message) || "Something went wrong.";
}
