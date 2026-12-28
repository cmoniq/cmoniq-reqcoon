/**
 * The theme of the page: Dark-first Ligne Claire default with full Light toggle parity.
 *
 * First visit opens in Dark mode (`data-theme="dark"`), and toggling switches smoothly
 * to Light (`data-theme="light"`) and persists the choice in `localStorage`.
 */
export const SCRIPT_THEME = `const THEME_KEY = "reqcoon:theme";

function readStoredTheme() {
  try { return localStorage.getItem(THEME_KEY); } catch (e) { return null; }
}
function storeTheme(theme) {
  try { localStorage.setItem(THEME_KEY, theme); } catch (e) { /* a blocked storage must not break the cockpit */ }
}
function applyTheme(theme) {
  const t = theme === "light" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", t);
  const toggle = document.getElementById("themeToggleBtn");
  if (toggle) {
    const isDark = t === "dark";
    toggle.setAttribute("aria-checked", isDark ? "true" : "false");
    toggle.setAttribute("aria-label", isDark ? "Switch to light mode" : "Switch to dark mode");
  }
}
function readQueryTheme() {
  try {
    const search = typeof window !== "undefined" && window.location ? window.location.search : "";
    const value = new URLSearchParams(search).get("theme");
    return value === "light" || value === "dark" ? value : null;
  } catch (e) {
    return null;
  }
}
function initTheme() {
  const queryTheme = readQueryTheme();
  const stored = readStoredTheme();
  applyTheme(queryTheme || (stored === "light" ? "light" : "dark"));
  const toggle = document.getElementById("themeToggleBtn");
  if (toggle) {
    toggle.addEventListener("click", () => {
      const cur = document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
      const next = cur === "dark" ? "light" : "dark";
      storeTheme(next);
      applyTheme(next);
    });
  }
}

/* ==========================================================================
   THE EXTENSIONS — each connected extension brings its own medium along.
   ========================================================================== */
`
