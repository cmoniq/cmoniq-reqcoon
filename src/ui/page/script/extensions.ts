/**
 * The connected extensions: the bar that names the projects of the workspace.
 *
 * An extension that is not connected draws nothing, so the bar tells the
 * reader which projects of the workspace the page knows.
 */
export const SCRIPT_EXTENSIONS = `const EXTENSIONS = [
  { id: "reqoncile", label: "Reqoncile" },
  { id: "rattorney", label: "Rattorney" },
  { id: "rizzstructions", label: "Rizzstructions" },
];
const EXT_KEY = "reqcoon:extensions";
const extVisible = { reqoncile: true, rattorney: true, rizzstructions: true };

function readExtVisibility() {
  try {
    const raw = localStorage.getItem(EXT_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    for (const e of EXTENSIONS) if (typeof saved[e.id] === "boolean") extVisible[e.id] = saved[e.id];
  } catch (e) { /* a broken preference must not break the cockpit */ }
}
function storeExtVisibility() {
  try { localStorage.setItem(EXT_KEY, JSON.stringify(extVisible)); } catch (e) { /* ignored on purpose */ }
}
/* An extension is connected when the report carries its data. */
function connectedExtensions() {
  const ids = [];
  for (const sys of report.systems || []) {
    if (sys.reqoncile) ids.push("reqoncile");
    if (sys.rattorney) ids.push("rattorney");
    if (sys.instructionSet) ids.push("rizzstructions");
  }
  if (report.workspaceInstructions) ids.push("rizzstructions");
  return EXTENSIONS.filter(e => ids.includes(e.id));
}
function renderExtensionBar() {
  const bar = document.getElementById("extSwitchBar");
  if (!bar) return;
  const connected = connectedExtensions();
  bar.hidden = connected.length === 0;
  const wanted = connected.map(e => e.id).join(",");
  // The switches are rebuilt only when the set of extensions changes: a rebuild
  // would throw away the focus of the switch the user has just pressed.
  if (bar.dataset.connected !== wanted) {
    bar.dataset.connected = wanted;
    bar.innerHTML = connected.map(e =>
      '<button type="button" class="lc-capsule-switch ext-switch ext-' + e.id + '" role="switch" aria-checked="true" data-ext="' + e.id + '" title="Show or hide the ' + e.label + ' panel">' +
      '<span class="lc-track ext-track" aria-hidden="true"><span class="lc-thumb ext-thumb"></span></span>' +
      '<span class="lc-switch-label ext-label">' + e.label + '</span><span class="lc-switch-state ext-state">On</span></button>'
    ).join("");
    bar.querySelectorAll("[data-ext]").forEach(b => b.addEventListener("click", () => {
      const id = b.dataset.ext;
      extVisible[id] = !extVisible[id];
      storeExtVisibility();
      renderAll(false);
    }));
  }
  bar.querySelectorAll("[data-ext]").forEach(b => {
    const on = Boolean(extVisible[b.dataset.ext]);
    b.setAttribute("aria-checked", on ? "true" : "false");
    const state = b.querySelector(".ext-state");
    if (state) state.textContent = on ? "On" : "Off";
  });
}

`
