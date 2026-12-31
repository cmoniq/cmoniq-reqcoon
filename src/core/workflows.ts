/**
 * Multi-kind `WORKFLOWS.md` proof & design-link helpers and public parser exports (SRQ-REQ-097).
 */

import { existsSync, readFileSync, statSync } from "node:fs"
import { dirname, isAbsolute, join, posix, relative, resolve } from "node:path"
import type { AlignmentFinding } from "./findings.js"
import { hashNodeContent, sha256Content } from "./hash.js"
import {
  collectDesignMoments,
  parseWorkflowDocumentText,
  parseWorkflowFile,
  WORKFLOW_PROOF_PLACEHOLDER_RE,
  type ParsedWorkflowDocument,
} from "./workflow-parser.js"
import type { ParsedWorkflowSection, WorkflowProofEntry } from "./workflow-types.js"

export { collectDesignMoments, parseWorkflowDocumentText, parseWorkflowFile, type ParsedWorkflowDocument }

/** Validate `Proof:` test file paths, containment inside `rootDir`, placeholders, and exact `WF-*` tags. */
export function validateWorkflowProofs(
  rootDir: string,
  section: ParsedWorkflowSection,
  findings: AlignmentFinding[],
): WorkflowProofEntry[] {
  if (!section.proofRaw) return []
  if (WORKFLOW_PROOF_PLACEHOLDER_RE.test(section.proofRaw)) {
    findings.push({
      severity: "warning",
      kind: "workflow-contract",
      nodeId: section.id,
      path: section.file,
      message: `${section.id}: Proof field contains a non-proof placeholder ("${section.proofRaw}")`,
    })
    return []
  }
  if (section.proofPaths.length === 0) {
    findings.push({
      severity: "warning",
      kind: "workflow-contract",
      nodeId: section.id,
      path: section.file,
      message: `${section.id}: Proof field names no backticked relative test file path`,
    })
    return []
  }

  const resolvedRoot = resolve(rootDir)
  const entries: WorkflowProofEntry[] = []
  for (const relTest of section.proofPaths) {
    const abs = resolve(resolvedRoot, relTest)
    const rel = relative(resolvedRoot, abs)
    const escapes =
      isAbsolute(relTest) ||
      rel === "" ||
      rel === ".." ||
      rel.startsWith("../") ||
      rel.startsWith("..\\") ||
      isAbsolute(rel)
    if (escapes || !existsSync(abs) || !statSync(abs).isFile()) {
      findings.push({
        severity: "incident",
        kind: "broken-link",
        nodeId: section.id,
        path: relTest,
        message: `${section.id}: Proof test file "${relTest}" does not exist inside project root`,
      })
      entries.push({ path: relTest, exists: false, tagged: false })
      continue
    }
    const rawBytes = readFileSync(abs)
    const sha256 = sha256Content(rawBytes)
    const tagged = rawBytes.toString("utf8").includes(section.id)
    if (!tagged) {
      findings.push({
        severity: "warning",
        kind: "workflow-contract",
        nodeId: section.id,
        path: relTest,
        message: `${section.id}: Proof test file "${relTest}" does not contain tag "${section.id}"`,
      })
    }
    entries.push({ path: relTest, exists: true, tagged, sha256 })
  }
  return entries
}

/** Resolve the sibling/configured `DESIGN.md` path for a workflow file. */
export function resolveDesignDocForWorkflow(
  rootDir: string,
  workflowRelPath: string,
  explicitDesignPath?: string,
): { readonly absPath: string; readonly relPath: string } {
  if (explicitDesignPath) {
    return {
      absPath: isAbsolute(explicitDesignPath) ? explicitDesignPath : resolve(rootDir, explicitDesignPath),
      relPath: explicitDesignPath.replace(/\\/g, "/"),
    }
  }
  const dir = posix.dirname(workflowRelPath.replace(/\\/g, "/"))
  const relPath = dir === "." ? "DESIGN.md" : posix.join(dir, "DESIGN.md")
  return { absPath: resolve(rootDir, relPath), relPath }
}

/** Check whether a sibling `DESIGN.md` mentions the workflow filename (`WORKFLOWS.md`). */
export function designLinksToWorkflowFile(designAbsPath: string, workflowRelPath: string): boolean {
  if (!existsSync(designAbsPath)) return true
  const baseName = posix.basename(workflowRelPath.replace(/\\/g, "/"))
  try {
    const content = readFileSync(designAbsPath, "utf8")
    return content.includes(baseName) || content.includes(workflowRelPath.replace(/\\/g, "/"))
  } catch {
    return true
  }
}

/** Project-relative filename of `WORKFLOWS.md` for design-doc findings. */
export function workflowBasename(workflowRelPath: string): string {
  return posix.basename(workflowRelPath.replace(/\\/g, "/"))
}

/** Compute combined hash for a list of workflows traced by one requirement. */
export function combineWorkflowHashes(
  workflows: readonly { readonly id: string; readonly workflowHash: string }[],
): string {
  const parts = [...workflows]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((wf) => `${wf.id}:${wf.workflowHash}`)
  return hashNodeContent(parts.join("\n"))
}

export { dirname, join }
