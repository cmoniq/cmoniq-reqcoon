/**
 * In-cockpit AJAX developer sign-in dialog and top-bar Sign in / Sign out controller.
 *
 * Keeps authentication inside the live Reqcoon cockpit without navigating away or
 * reloading the document: `POST /login` and `POST /logout` run over `fetch()` with the
 * session CSRF token, then refresh `/api/state` in place and normalize `/login` via
 * `history.replaceState`.
 */
export const SCRIPT_AUTH_DIALOG = `
let authLoggedIn = AUTH_LOGGED_IN;

function syncAuthUi() {
  const btn = document.getElementById("authActionBtn");
  if (!btn) return;
  btn.hidden = !AUTH_ENABLED;
  btn.textContent = authLoggedIn ? "Sign out" : "Sign in";
  btn.setAttribute("aria-label", authLoggedIn ? "Sign out of developer session" : "Sign in as developer");
}

function setAuthMessage(text) {
  const msg = document.getElementById("authDialogMessage");
  if (msg) msg.textContent = text || "";
}

function openAuthDialog(reason) {
  const dialog = document.getElementById("authDialog");
  if (!dialog) return;
  setAuthMessage(reason || "");
  const pwd = document.getElementById("authPasswordInput");
  if (pwd) pwd.value = "";
  if (!dialog.open) {
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }
  if (pwd && typeof pwd.focus === "function") pwd.focus();
}

function closeAuthDialog() {
  const dialog = document.getElementById("authDialog");
  if (!dialog) return;
  if (typeof dialog.close === "function") dialog.close();
  else dialog.removeAttribute("open");
}

async function reloadStateAfterAuth(label) {
  if (!LIVE) return;
  const seq = ++stateReloadSeq;
  showStageLoading(label || "Updating workspace state…");
  try {
    const res = await fetch("/api/state", { cache: "no-store" });
    if (seq !== stateReloadSeq) return;
    if (!res.ok) throw new Error("Workspace state could not be loaded (" + res.status + ").");
    const state = await res.json();
    if (seq !== stateReloadSeq) return;
    report = state.report;
    proposals = state.proposals || {};
    hideStageLoading();
    renderAll(false);
  } catch (err) {
    if (seq !== stateReloadSeq) return;
    hideStageLoading();
    toast("State refresh failed: " + (err && err.message ? err.message : String(err)), true);
  }
}

(function initAuthDialog() {
  syncAuthUi();
  const btn = document.getElementById("authActionBtn");
  const dialog = document.getElementById("authDialog");
  const dialogCloseBtn = document.getElementById("authDialogClose");
  const cancelBtn = document.getElementById("authDialogCancel");
  const form = document.getElementById("authLoginForm");

  btn?.addEventListener("click", async () => {
    if (!AUTH_ENABLED) return;
    if (!authLoggedIn) {
      openAuthDialog("");
      return;
    }
    btn.disabled = true;
    try {
      const res = await fetch("/logout", {
        method: "POST",
        headers: { "X-CSRF-Token": CSRF },
      });
      if (!res.ok) {
        toast("Sign out failed (" + res.status + ").", true);
        return;
      }
      authLoggedIn = false;
      syncAuthUi();
      await reloadStateAfterAuth("Signing out…");
      toast("Signed out.");
    } catch (err) {
      toast("Sign out failed: " + (err && err.message ? err.message : String(err)), true);
    } finally {
      btn.disabled = false;
    }
  });

  dialogCloseBtn?.addEventListener("click", () => closeAuthDialog());
  cancelBtn?.addEventListener("click", () => closeAuthDialog());
  dialog?.addEventListener("cancel", (ev) => {
    ev.preventDefault();
    closeAuthDialog();
  });
  dialog?.addEventListener("click", (ev) => {
    if (ev.target === dialog) closeAuthDialog();
  });

  form?.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;
    setAuthMessage("");
    try {
      const payload = Object.fromEntries(new FormData(form));
      const res = await fetch("/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": CSRF },
        body: JSON.stringify(payload),
      });
      const answer = await res.json().catch(() => ({ ok: false, error: "Invalid server response." }));
      if (!res.ok || !answer.ok) {
        setAuthMessage(answer.error || "Sign in failed.");
        return;
      }
      authLoggedIn = true;
      syncAuthUi();
      closeAuthDialog();
      if (typeof window !== "undefined" && window.location && window.location.pathname === "/login") {
        try { history.replaceState(null, "", "/"); } catch { /* ignore history restrictions */ }
      }
      await reloadStateAfterAuth("Loading developer records…");
      toast("Signed in.");
    } catch (err) {
      setAuthMessage("Sign in failed: " + (err && err.message ? err.message : String(err)));
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  if (AUTH_OPEN_ON_BOOT && AUTH_ENABLED && !authLoggedIn) {
    openAuthDialog("");
  }
})();
`
