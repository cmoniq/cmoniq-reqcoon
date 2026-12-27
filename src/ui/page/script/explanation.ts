/**
 * The explanation of a requirement: what its state means for the reader.
 *
 * The box says what the state of the requirement means. A requirement that is only
 * partly built says both what is built and what is missing: the two halves are
 * written in its verification, and the box names them.
 */
export const SCRIPT_EXPLANATION = `function partialParts(verification) {
  // The verification of a partly built requirement carries the two halves: what is
  // built and what is missing. The box names them, so the reader does not have to
  // read the verification a second time.
  const text = String(verification || "");
  const builtAt = text.indexOf("Partly built:");
  if (builtAt < 0) return null;
  const missingAt = text.indexOf("Missing:", builtAt);
  const built = (missingAt < 0 ? text.slice(builtAt) : text.slice(builtAt, missingAt))
    .slice("Partly built:".length)
    .trim();
  const missing = missingAt < 0 ? "" : text.slice(missingAt + "Missing:".length).trim();
  return { built: built, missing: missing };
}

function explainBoxHtml(tone, iconId, bodyHtml) {
  const toneAttr = tone === "aigen" ? ' data-tone="draft"' : "";
  return \`<div class="lc-explain-box explain-box \${tone}"\${toneAttr}><svg class="lc-icon explain-ico" viewBox="0 0 16 16" aria-hidden="true"><use href="#\${iconId}"/></svg><div class="explain-copy">\${bodyHtml}</div></div>\`;
}

function srqStatusExplanation(s) {
  let explanation;
  if (s.testStatus === "failed") {
    explanation = explainBoxHtml("bad", "ico-st-drifted", \`<strong>The functional test fails:</strong> The test that proves this requirement does not pass, so the behaviour it describes is not there. This requirement is reported as <strong>Broken</strong> — never as up to date.\`);
  } else if (s.unalignedChangeIncident) {
    explanation = explainBoxHtml("bad", "ico-st-drifted", \`<strong>Code changed without updating requirements:</strong> Implementation files changed since the last audit, while this requirement and its documentation stayed untouched.\`);
  } else if (s.alignmentState === "drifted") {
    explanation = explainBoxHtml("bad", "ico-st-drifted", \`<strong>Broken link or mismatch:</strong> One or more linked files are missing on disk, the documented state says violated, or the semantic audit found drift.\`);
  } else if (s.alignmentState === "unimplemented") {
    // A partly built requirement is not waiting to be built: the box says what is
    // there and what is missing.
    const parts = s.docState === "partial" ? partialParts(s.verification) : null;
    if (parts) {
      explanation = explainBoxHtml("open", "ico-st-planned", \`<strong>Partly built:</strong> This requirement is documented as <code>\${esc(s.docState)}</code>: part of it is built and part of it is missing. <strong>What is built:</strong> \${esc(parts.built)}. <strong>What is missing:</strong> \${esc(parts.missing)}.\`);
    } else if (s.docState === "partial") {
      explanation = explainBoxHtml("open", "ico-st-planned", \`<strong>Partly built:</strong> This requirement is documented as <code>\${esc(s.docState)}</code>: part of it is built and part of it is missing. What is built and what is missing is written in the verification above.\`);
    } else {
      explanation = explainBoxHtml("open", "ico-st-planned", \`<strong>Planned (not built yet):</strong> This requirement is documented as <code>\${esc(s.docState)}</code> and is waiting to be implemented.\`);
    }
  } else if (s.alignmentState === "aligned") {
    explanation = explainBoxHtml("good", "ico-st-aligned", \`<strong>Up to date:</strong> The semantic audit looked at the files of today and found no difference.\`);
  } else if (s.staleReasons.includes("never audited")) {
    explanation = explainBoxHtml("warn", "ico-st-stale", \`<strong>Needs an audit:</strong> No audit of this requirement speaks about the files of today.\`);
  } else {
    explanation = explainBoxHtml("warn", "ico-st-stale", \`<strong>Needs an audit:</strong> The last audit is about files that changed since (\${esc(s.staleReasons.join(", "))}).\`);
  }
  // The decision of the human stands next to the state of the machine: it never replaces
  // it, and the machine never replaces it.
  const alignment = s.alignmentReview || {};
  if (alignment.human === "fulfilled") {
    explanation += explainBoxHtml("good", "ico-hr-fulfilled", \`<strong>Your alignment review:</strong> You marked this requirement as fulfilled\${alignment.stale ? " (outdated — requirement text changed or an audit found an affecting change)" : ""}.\`);
  } else if (alignment.human === "violated") {
    explanation += explainBoxHtml("bad", "ico-hr-violated", \`<strong>Your alignment review:</strong> You marked this requirement as violated\${alignment.stale ? " (outdated — requirement text changed or an audit found an affecting change)" : ""}. The state above is the machine's, and your decision does not change it.\`);
  } else if (alignment.human === "unreviewed") {
    explanation += explainBoxHtml("warn", "ico-hr-unreviewed", \`<strong>Your alignment review:</strong> You have not looked at the fulfilment of this requirement yet. Click <strong>Mark Fulfilled</strong> or <strong>Mark Violated</strong> to record your decision.\`);
  }
  // The requirement review is a decision of its own: the human says whether the
  // requirement itself is good, the agent whether it is sound.
  const requirement = s.requirementReview || {};
  if (requirement.human === "accepted") {
    explanation += explainBoxHtml("good", "ico-hr-fulfilled", \`<strong>Your requirement review:</strong> You accepted this requirement\${requirement.stale ? " (outdated — requirement text changed)" : ""}.\`);
  } else if (requirement.human === "disputed") {
    explanation += explainBoxHtml("bad", "ico-hr-violated", \`<strong>Your requirement review:</strong> You disputed this requirement\${requirement.review?.reason ? " — " + esc(requirement.review.reason) : ""}\${requirement.stale ? " (outdated — requirement text changed)" : ""}. (Review verdict only; never edits .specify/.)\`);
  }
  // The provenance of a requirement is told next to its state, never instead of it.
  if (s.isAiDraft) {
    explanation += explainBoxHtml("aigen", "ico-ai-drafted", \`<strong>AI-drafted (awaiting your review):</strong> \${esc(s.aiReason || "Drafted automatically from code or context and not yet accepted by you.")}\`);
  }
  return explanation;
}

`
