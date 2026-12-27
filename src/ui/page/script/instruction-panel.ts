/**
 * The Project Handbook (rizzstructions) panel for a system.
 *
 * Shows the develop and use scopes, declared rules, skills, conditional instructions,
 * MCP server counts, and attached domains when the rizzstructions extension is visible.
 */
export const SCRIPT_INSTRUCTION_PANEL = `function renderInstructionScopeCard(scope, kind, title, targetId) {
  const rules = scope.rulesPath
    ? \`<div class="scope-stat"><span>Rules</span><span><span class="state-glyph" aria-hidden="true">\${presenceGlyph(scope.rulesExists)}</span> \${scope.rulesExists ? "present" : "missing"}</span></div>\`
    : \`<div class="scope-stat"><span>Rules</span><span class="lc-small-print muted">none declared</span></div>\`;
  const skills = (scope.skills && scope.skills.length)
    ? \`<div class="skill-pills">\${scope.skills.map(s => \`<span class="lc-item-chip is-compact skill-pill \${s.exists ? "" : "missing"}"\${s.exists ? "" : ' data-tone="bad"'} title="\${esc(s.path)}"><span class="state-glyph" aria-hidden="true">\${presenceGlyph(s.exists)}</span> \${esc(s.id)}</span>\`).join("")}</div>\`
    : \`<div class="lc-small-print muted" style="margin-top:6px;">No skills in this scope</div>\`;
  // A named scope is addressed by its name: the phrase is what reaches it, and a card that
  // hides the phrase teaches the short form that does not work.
  const name = scope.name ? \`<span class="lc-mono scope-name">\${esc(scope.name)}</span>\` : "";
  const phrase = (kind === "use" && scope.name)
    ? \`<div class="scope-stat"><span>Reach it with</span><span class="lc-mono mono">use \${esc(targetId)} \${esc(scope.name)}</span></div>\`
    : "";
  return \`
    <div class="lc-cell scope-card">
      <div class="scope-card-head"><span class="lc-kind-badge is-quiet scope-kind scope-kind-\${kind}" data-kind="\${kind === "develop" ? "prq" : "uc"}">\${kind}</span><span>\${esc(title)}</span>\${name}</div>
      \${rules}
      \${phrase}
      <div class="scope-stat"><span>Conditional instructions</span><span>\${scope.instructionCount}</span></div>
      <div class="scope-stat"><span>MCP servers</span><span>\${scope.mcpServerCount}</span></div>
      \${skills}
    </div>
  \`;
}

function renderInstructionSetPanel(sys) {
  // The switch in the top bar owns the visibility: the panel follows it.
  // NOTE: the guard is inline because the test sandboxes run this function alone.
  if (typeof extVisible !== "undefined" && !extVisible.rizzstructions) return "";
  const set = sys.instructionSet;
  if (!set) return "";
  const editLink = set.uiUrl
    ? \`<a class="lc-docs-link docs-link" href="\${esc(set.uiUrl)}" target="_blank" rel="noopener noreferrer">Edit in Rizzstructions</a>\`
    : "";
  const head = \`<div class="lc-card-head card-head"><h3>Project Handbook (rizzstructions)</h3>\${editLink}</div>\`;

  if (!set.linked) {
    return \`
      <div class="lc-card card">
        \${head}
        \${explainBoxHtml("", "ico-st-planned", \`No rizzstructions target linked (<span class="lc-mono mono">\${esc(set.targetId)}</span>)\`)}
      </div>
    \`;
  }

  const develop = set.develop
    ? renderInstructionScopeCard(set.develop, "develop", "Develop (Work ON)", set.targetId)
    : \`<div class="lc-cell scope-card"><div class="lc-small-print muted">No develop scope</div></div>\`;
  const use = set.use
    ? renderInstructionScopeCard(set.use, "use", "Use (Usage manual)", set.targetId)
    : \`<div class="lc-cell scope-card">
        <div class="lc-small-print muted">No use scope defined yet</div>
      </div>\`;

  // The domains this project handbook brings along: they cross the projects, so they are named, not listed.
  const domains = (set.domains && set.domains.length)
    ? \`<div class="scope-stat"><span>Domains</span><span class="skill-pills">\${set.domains.map(d => \`<a class="lc-item-chip is-compact skill-pill" href="\${esc(domainStudioLink(set.uiUrl, d))}" target="_blank" rel="noopener noreferrer">\${esc(d)}</a>\`).join("")}</span></div>\`
    : "";

  return \`
    <div class="lc-card card">
      \${head}
      <div class="scope-cards">
        \${develop}
        \${use}
      </div>
      \${domains}
    </div>
  \`;
}
`
