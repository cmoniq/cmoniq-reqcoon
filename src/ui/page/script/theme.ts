/**
 * The theme of the page: the two voices of the sheet.
 *
 * The theme is the one choice of the reader that the page keeps for him: the
 * stored value wins over the one the system asks for.
 */
export const SCRIPT_THEME = `const THEME_KEY = "reqcoon:theme";

function readStoredTheme() {
  try { return localStorage.getItem(THEME_KEY); } catch (e) { return null; }
}
function storeTheme(theme) {
  try { localStorage.setItem(THEME_KEY, theme); } catch (e) { /* a blocked storage must not break the cockpit */ }
}
function systemTheme() {
  if (!window.matchMedia) return "dark";
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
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
function initTheme() {
  const stored = readStoredTheme();
  applyTheme(stored === "light" || stored === "dark" ? stored : systemTheme());
  // The OS keeps its say as long as no manual override is saved.
  if (window.matchMedia) {
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = () => { if (!readStoredTheme()) applyTheme(systemTheme()); };
    if (mq.addEventListener) mq.addEventListener("change", onChange);
    else if (mq.addListener) mq.addListener(onChange);
  }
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
