/**
 * Quick-action collector and row builder for Reqcoon's unified `Ctrl+K` Command Palette.
 */
export const SCRIPT_PALETTE_ACTIONS = `
function collectReqcoonPaletteActions() {
  const actions = [];
  const themeToggle = document.getElementById("themeToggleBtn");
  if (themeToggle) {
    const isLight = document.documentElement.getAttribute("data-theme") === "light";
    actions.push({
      kind: "action",
      label: isLight ? "Switch to Dark theme" : "Switch to Light theme",
      detail: "Theme · persists across cockpits",
      keywords: "theme light dark mode toggle appearance",
      run: () => themeToggle.click(),
    });
  }
  const projectsBtn = document.getElementById("projectsDrawerBtn");
  if (projectsBtn && !projectsBtn.hidden) {
    actions.push({
      kind: "action",
      label: "Toggle Projects drawer",
      detail: "View · switch project or inspect summary",
      keywords: "projects drawer switch workspace",
      run: () => projectsBtn.click(),
    });
  }
  const systemMapBtn = document.getElementById("systemMapToggleBtn");
  if (systemMapBtn && !systemMapBtn.hidden) {
    const isMapActive = systemMapBtn.getAttribute("aria-expanded") === "true";
    actions.push({
      kind: "action",
      label: isMapActive ? "Close System Map" : "Open System Map",
      detail: "Modal · layered interface map with Requirements and Workflows",
      keywords: "map system interface layers requirements workflows cmoniq-map modal",
      run: () => systemMapBtn.click(),
    });
  }
  const infoBtn = document.getElementById("infoBtn");
  if (infoBtn && document.documentElement.getAttribute("data-embed") !== "pane") {
    actions.push({
      kind: "action",
      label: "Open UI guide",
      detail: "Guide · explain canvas and symbols",
      keywords: "info guide help legend symbols explain",
      run: () => infoBtn.click(),
    });
  }
  if (document.documentElement.getAttribute("data-embed") === "pane") {
    const fullAnchor = document.getElementById("openFullBtn");
    if (fullAnchor && fullAnchor.href) {
      actions.push({
        kind: "action",
        label: "Open full window",
        detail: "Pane · open in full browser tab",
        keywords: "open full window tab pane popout",
        run: () => window.open(fullAnchor.href, "_blank", "noopener,noreferrer"),
      });
    }
  }
  return actions;
}

function buildReqcoonPaletteActionRow(act, active, onInvoke) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = active ? "lc-row file-item is-current" : "lc-row file-item";
  if (active) btn.setAttribute("aria-current", "true");
  const body = document.createElement("span");
  body.className = "lc-row-main file-item-body";
  const name = document.createElement("span");
  name.className = "lc-row-name fname";
  name.textContent = act.label;
  const detail = document.createElement("span");
  detail.className = "lc-row-detail fdir";
  detail.textContent = act.detail;
  body.appendChild(name);
  body.appendChild(detail);
  btn.appendChild(body);
  btn.addEventListener("click", () => onInvoke(act));
  return btn;
}
`
