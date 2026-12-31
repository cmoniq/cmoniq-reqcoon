/**
 * Multi-kind `WORKFLOWS.md` Markdown parser (SRQ-REQ-097).
 *
 * Pure zero-dependency Markdown reader matching `parser.ts` and `element-docs.ts`.
 * Parses `WF-<PREFIX>-NN` sections across `ui`, `agent`, `dev`, `ops`, `cli`, and custom
 * lowercase kebab-case kinds, computing per-section `workflowHash` digests.
 */

import { existsSync, readFileSync, statSync } from "node:fs"
import { isAbsolute, resolve } from "node:path"
import { PUBLIC_INTERFACE_TYPES } from "@cmoniq/cmoniq-map"
import type { AlignmentFinding } from "./findings.js"
import { hashNodeContent } from "./hash.js"
import { parseStepCommandsField, STEP_COMMANDS_FIELD } from "./workflow-step-commands.js"
import {
  EMPTY_MOMENT_TOKENS,
  GENERAL_FLOW_HEADER_PREFIXES,
  REQUIRED_WORKFLOW_META_FIELDS,
  UI_BREADBOARD_HEADER_PREFIXES,
  WORKFLOW_ID_PATTERN,
  WORKFLOW_KIND_PATTERN,
  type GeneralWorkflowStepRow,
  type ParsedWorkflowSection,
  type UiWorkflowStepRow,
  type WorkflowConnectionRef,
  type WorkflowStepRow,
} from "./workflow-types.js"

const ANY_H2_RE = /^##\s+(.+)$/
const WF_HEADING_RE = /^##\s+`?([^`\s]+)`?\s*(?:—|--|-|:)\s*(.+)$/
const REQ_ID_RE = /\b((?:VIS|PRQ|EPI|UC|SRQ)-[A-Z0-9]+-[0-9]{3})\b/g
const META_FIELD_RE = /^\s*-\s+\*\*([^*]+?):\*\*\s*(.*)$/
const BACKTICK_RE = /`([^`]+)`/g
const SEPARATOR_ROW_RE = /^\|(?:\s*:?-{3,}:?\s*\|)+\s*$/
const CONNECTION_TRIPLE_RE = /^([a-z0-9][a-z0-9-]*)\s*(?:->|→)\s*([a-z0-9][a-z0-9-]*)\s*\(\s*([a-z0-9-]+)\s*\)$/i
const PUBLIC_INTERFACE_TYPE_SET = new Set<string>(PUBLIC_INTERFACE_TYPES)

/** Non-proof placeholder marker shared with `workflows.ts`. */
export const WORKFLOW_PROOF_PLACEHOLDER_RE = /\b(?:planned|tbd|todo)\b/i

interface NumberedLine {
  readonly lineNo: number
  readonly text: string
}

/** Result of parsing one workflow Markdown document. */
export interface ParsedWorkflowDocument {
  readonly file: string
  readonly exists: boolean
  readonly sections: readonly ParsedWorkflowSection[]
  readonly findings: readonly AlignmentFinding[]
}

function visibleLinesOutsideFences(lines: readonly string[]): NumberedLine[] {
  const out: NumberedLine[] = []
  let inFence = false
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? ""
    if (line.trimStart().startsWith("```")) {
      inFence = !inFence
      continue
    }
    if (!inFence) out.push({ lineNo: i + 1, text: line })
  }
  return out
}

function parseMarkdownRow(line: string): string[] {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim())
}

function stripOuterBold(text: string): string {
  const match = /^\*\*(.+)\*\*$/.exec(text.trim())
  return (match ? match[1] : text).trim()
}

function extractBacktickTokens(raw: string): string[] {
  const tokens: string[] = []
  for (const match of raw.matchAll(BACKTICK_RE)) {
    const tok = (match[1] ?? "").trim()
    if (tok) tokens.push(tok)
  }
  return tokens
}

function extractRequirementIds(raw: string): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const match of raw.matchAll(REQ_ID_RE)) {
    const id = match[1] ?? ""
    if (id && !seen.has(id)) {
      seen.add(id)
      out.push(id)
    }
  }
  return out
}

function parseConnectionsField(
  raw: string,
  wfId: string,
  file: string,
  findings: AlignmentFinding[],
): WorkflowConnectionRef[] {
  const backticked = extractBacktickTokens(raw)
  const parts =
    backticked.length > 0
      ? backticked
      : raw.split(",").map((part) => part.trim()).filter((p) => p && p !== "—" && p !== "-" && p.toLowerCase() !== "none")
  const out: WorkflowConnectionRef[] = []
  const seen = new Set<string>()
  for (const item of parts) {
    const match = CONNECTION_TRIPLE_RE.exec(item.trim())
    if (!match) {
      findings.push({
        severity: "warning",
        kind: "workflow-contract",
        nodeId: wfId,
        path: file,
        message: `${wfId}: malformed Connections entry "${item}" (expected "<from> -> <to> (<type>)")`,
      })
      continue
    }
    const from = match[1]!.toLowerCase()
    const to = match[2]!.toLowerCase()
    const type = match[3]!.toLowerCase()
    if (!PUBLIC_INTERFACE_TYPE_SET.has(type)) {
      findings.push({
        severity: "warning",
        kind: "workflow-contract",
        nodeId: wfId,
        path: file,
        message: `${wfId}: unknown connection type "${type}" in "${from} -> ${to} (${type})" (allowed: ${PUBLIC_INTERFACE_TYPES.join(", ")})`,
      })
      continue
    }
    const key = `${from}|${to}|${type}`
    if (!seen.has(key)) {
      seen.add(key)
      out.push({ from, to, type })
    }
  }
  return out
}

function parseMapViewField(raw: string): string | undefined {
  const trimmed = raw.trim()
  if (!trimmed || trimmed === "—" || trimmed === "-" || trimmed.toLowerCase() === "none") return undefined
  return (extractBacktickTokens(trimmed)[0] ?? trimmed).trim() || undefined
}

function extractProofPaths(proofRaw: string, wfId: string): string[] {
  return extractBacktickTokens(proofRaw).filter((tok) => tok !== wfId && !WORKFLOW_ID_PATTERN.test(tok))
}

function parseStepTable(
  bodyLines: readonly string[],
  kind: string,
  wfId: string,
  file: string,
  findings: AlignmentFinding[],
): { readonly steps: WorkflowStepRow[]; readonly moments: string[] } {
  const isUi = kind === "ui"
  const expectedPrefixes = isUi ? UI_BREADBOARD_HEADER_PREFIXES : GENERAL_FLOW_HEADER_PREFIXES
  let tableRows: string[][] | undefined
  for (let idx = 0; idx < bodyLines.length; idx += 1) {
    const line = bodyLines[idx] ?? ""
    const next = bodyLines[idx + 1] ?? ""
    if (!line.trimStart().startsWith("|") || idx + 1 >= bodyLines.length || !SEPARATOR_ROW_RE.test(next.trim())) continue
    const headers = parseMarkdownRow(line).map((cell) => cell.toLowerCase())
    if (headers.length === expectedPrefixes.length && expectedPrefixes.every((p, col) => (headers[col] ?? "").startsWith(p))) {
      const rows: string[][] = []
      idx += 2
      while (idx < bodyLines.length && (bodyLines[idx] ?? "").trimStart().startsWith("|")) {
        rows.push(parseMarkdownRow(bodyLines[idx]!))
        idx += 1
      }
      tableRows = rows
      break
    }
  }
  if (!tableRows || tableRows.length === 0) {
    const expectedDesc = isUi
      ? "6-column Breadboard step table (`Step | Place | Affordance ... | UI State ... | Moment | Next Place`)"
      : "5-column operational flow table (`Step | Surface | Action | State & Output | Next`)"
    findings.push({ severity: "warning", kind: "workflow-contract", nodeId: wfId, path: file, message: `${wfId}: missing ${expectedDesc} with >= 1 step row` })
    return { steps: [], moments: [] }
  }
  const steps: WorkflowStepRow[] = []
  const moments: string[] = []
  const seenMoments = new Set<string>()
  const requiredCols: readonly [number, string][] = isUi
    ? [[0, "Step"], [1, "Place"], [2, "Affordance"], [3, "UI State"], [5, "Next Place"]]
    : [[0, "Step"], [1, "Surface"], [2, "Action"], [3, "State & Output"], [4, "Next"]]

  for (let rowIdx = 0; rowIdx < tableRows.length; rowIdx += 1) {
    const row = tableRows[rowIdx]!
    const rowNum = rowIdx + 1
    if (row.length !== expectedPrefixes.length) {
      findings.push({ severity: "warning", kind: "workflow-contract", nodeId: wfId, path: file, message: `${wfId}: step row ${rowNum} has ${row.length} column(s) (expected ${expectedPrefixes.length})` })
      continue
    }
    for (const [colIdx, label] of requiredCols) {
      if (!row[colIdx]) {
        findings.push({ severity: "warning", kind: "workflow-contract", nodeId: wfId, path: file, message: `${wfId}: ${isUi ? "Breadboard" : "step"} row ${rowNum} has an empty "${label}" cell` })
      }
    }
    if (isUi) {
      const moment = stripOuterBold(row[4] ?? "")
      if (!EMPTY_MOMENT_TOKENS.has(moment) && !seenMoments.has(moment)) {
        seenMoments.add(moment)
        moments.push(moment)
      }
      steps.push({ step: row[0] ?? "", place: row[1] ?? "", affordance: row[2] ?? "", uiState: row[3] ?? "", moment, nextPlace: row[5] ?? "" } satisfies UiWorkflowStepRow)
    } else {
      steps.push({ step: row[0] ?? "", surface: row[1] ?? "", action: row[2] ?? "", stateOutput: row[3] ?? "", next: row[4] ?? "" } satisfies GeneralWorkflowStepRow)
    }
  }
  return { steps, moments }
}

function sectionHasStatechart(rawLines: readonly string[]): boolean {
  let inMermaid = false
  for (const line of rawLines) {
    const trimmed = line.trim()
    if (trimmed.startsWith("```")) {
      inMermaid = !inMermaid && /^```mermaid\b/i.test(trimmed)
      continue
    }
    if (inMermaid && /\bstateDiagram-v2\b/.test(trimmed)) return true
  }
  return false
}

/** Extract canonical Moment names from a `DESIGN.md` `| Moment | ... |` table. */
export function collectDesignMoments(designPath: string): ReadonlySet<string> | undefined {
  if (!existsSync(designPath)) return undefined
  let text: string
  try {
    text = readFileSync(designPath, "utf8")
  } catch {
    return undefined
  }
  const visible = visibleLinesOutsideFences(text.replace(/\r\n/g, "\n").split("\n"))
  const moments = new Set<string>()
  let foundTable = false
  for (let idx = 0; idx < visible.length; idx += 1) {
    const line = visible[idx]!.text
    if (!line.trimStart().startsWith("|")) continue
    const cells = parseMarkdownRow(line)
    if (cells.length === 0 || (cells[0] ?? "").toLowerCase() !== "moment" || idx + 1 >= visible.length || !SEPARATOR_ROW_RE.test(visible[idx + 1]!.text.trim())) continue
    foundTable = true
    idx += 2
    while (idx < visible.length && visible[idx]!.text.trimStart().startsWith("|")) {
      const cleaned = stripOuterBold(parseMarkdownRow(visible[idx]!.text)[0] ?? "")
      if (cleaned) moments.add(cleaned)
      idx += 1
    }
  }
  return foundTable ? moments : undefined
}

/** Parse one project workflow Markdown text (used both on disk and on Git commits for snapshots). */
export function parseWorkflowDocumentText(relPath: string, rawText: string): ParsedWorkflowDocument {
  const normalizedRel = relPath.replace(/\\/g, "/")
  const allLines = rawText.replace(/\r\n/g, "\n").split("\n")
  const visible = visibleLinesOutsideFences(allLines)
  const findings: AlignmentFinding[] = []
  const sections: ParsedWorkflowSection[] = []
  const seenIds = new Set<string>()

  const h2Entries = visible
    .map((entry, visPos) => ({ visPos, lineNo: entry.lineNo, heading: entry.text }))
    .filter((entry) => ANY_H2_RE.test(entry.heading))

  for (let i = 0; i < h2Entries.length; i += 1) {
    const current = h2Entries[i]!
    const next = h2Entries[i + 1]
    const bodyLines = visible.slice(current.visPos + 1, next ? next.visPos : visible.length).map((item) => item.text)
    const endLine = next ? next.lineNo - 1 : allLines.length

    const wfMatch = WF_HEADING_RE.exec(current.heading)
    if (!wfMatch) {
      if (current.heading.includes("WF-")) {
        findings.push({ severity: "warning", kind: "workflow-contract", path: normalizedRel, message: `${normalizedRel}:${current.lineNo}: malformed workflow heading "${current.heading}" (use \`## \`WF-<PREFIX>-NN\` — <Actor-goal title>\`)` })
      }
      continue
    }
    const rawId = wfMatch[1]!.trim()
    const title = wfMatch[2]!.trim()
    const idMatch = WORKFLOW_ID_PATTERN.exec(rawId)
    if (!idMatch) {
      findings.push({ severity: "warning", kind: "workflow-contract", nodeId: rawId, path: normalizedRel, message: `${normalizedRel}:${current.lineNo}: invalid workflow ID "${rawId}" (expected WF-<PREFIX>-NN)` })
      continue
    }
    if (seenIds.has(rawId)) {
      findings.push({ severity: "warning", kind: "duplicate-id", nodeId: rawId, path: normalizedRel, message: `${normalizedRel}:${current.lineNo}: duplicate workflow ID ${rawId}` })
      continue
    }
    seenIds.add(rawId)

    const meta = new Map<string, string>()
    let recoveryIdx: number | undefined
    for (let b = 0; b < bodyLines.length; b += 1) {
      const match = META_FIELD_RE.exec(bodyLines[b]!)
      if (!match) continue
      const key = match[1]!.trim()
      if (key === "Recovery & edge branches") recoveryIdx = b
      else if (!meta.has(key)) meta.set(key, match[2]!.trim())
    }
    for (const field of REQUIRED_WORKFLOW_META_FIELDS) {
      if (!meta.get(field)) {
        findings.push({ severity: "warning", kind: "workflow-contract", nodeId: rawId, path: normalizedRel, message: `${rawId}: missing required metadata field "- **${field}:**"` })
      }
    }
    const rawKind = (meta.get("Kind") ?? "").replace(/^`|`$/g, "").trim().toLowerCase()
    const kind = rawKind || "unknown"
    if (rawKind && !WORKFLOW_KIND_PATTERN.test(rawKind)) {
      findings.push({ severity: "warning", kind: "workflow-contract", nodeId: rawId, path: normalizedRel, message: `${rawId}: invalid workflow Kind "${meta.get("Kind")}" (expected lowercase kebab-case slug, e.g. ui, agent, dev, ops, cli)` })
    }

    const recoveryBranches: string[] = []
    if (recoveryIdx === undefined) {
      findings.push({ severity: "warning", kind: "workflow-contract", nodeId: rawId, path: normalizedRel, message: `${rawId}: missing required "- **Recovery & edge branches:**" block` })
    } else {
      const inlineRecovery = META_FIELD_RE.exec(bodyLines[recoveryIdx]!)?.[2]?.trim() ?? ""
      if (inlineRecovery) recoveryBranches.push(inlineRecovery)
      for (const line of bodyLines.slice(recoveryIdx + 1)) {
        const trimmed = line.trim()
        if (trimmed && !trimmed.startsWith("|") && trimmed.startsWith("- ")) recoveryBranches.push(trimmed.slice(2).trim())
      }
      if (recoveryBranches.length === 0) {
        findings.push({ severity: "warning", kind: "workflow-contract", nodeId: rawId, path: normalizedRel, message: `${rawId}: "- **Recovery & edge branches:**" lists no concrete branch bullets` })
      }
    }

    const tracesRaw = meta.get("Traces to") ?? ""
    const tracesTo = extractRequirementIds(tracesRaw)
    if (tracesRaw && !tracesTo.some((cid) => cid.startsWith("UC-") || cid.startsWith("SRQ-"))) {
      findings.push({ severity: "warning", kind: "workflow-contract", nodeId: rawId, path: normalizedRel, message: `${rawId}: "Traces to:" must cite at least one UC-* or SRQ-* requirement ID` })
    }
    const connectionsRaw = meta.get("Connections") ?? ""
    const connections = connectionsRaw ? parseConnectionsField(connectionsRaw, rawId, normalizedRel, findings) : []
    const mapView = parseMapViewField(meta.get("Map view") ?? "")
    const stepCommands = parseStepCommandsField(meta.get(STEP_COMMANDS_FIELD) ?? "", rawId, normalizedRel, findings)
    const proofRaw = meta.get("Proof") ?? ""
    const proofPaths = proofRaw && !WORKFLOW_PROOF_PLACEHOLDER_RE.test(proofRaw) ? extractProofPaths(proofRaw, rawId) : []
    const { steps, moments } = parseStepTable(bodyLines, kind, rawId, normalizedRel, findings)
    const rawSectionLines = allLines.slice(current.lineNo - 1, endLine)

    sections.push({
      id: rawId,
      prefix: idMatch[1]!,
      title,
      kind,
      file: normalizedRel,
      startLine: current.lineNo,
      endLine,
      workflowHash: hashNodeContent(rawSectionLines.join("\n").trimEnd()),
      tracesTo,
      actorSurfaces: meta.get("Actor & surfaces") ?? "",
      trigger: meta.get("Trigger") ?? "",
      interactionBudget: meta.get("Interaction budget") ?? "",
      successCriterion: meta.get("Success criterion") ?? "",
      proofRaw,
      proofPaths,
      connections,
      ...(mapView ? { mapView } : {}),
      stepCommands,
      steps,
      moments,
      recoveryBranches,
      hasStatechart: sectionHasStatechart(rawSectionLines),
    })
  }

  if (sections.length === 0) {
    findings.push({ severity: "warning", kind: "workflow-contract", path: normalizedRel, message: `${normalizedRel}: declares no valid "## \`WF-<PREFIX>-NN\` — ..." workflow section` })
  }
  return { file: normalizedRel, exists: true, sections, findings }
}

/** Read and parse a workflow Markdown file from disk relative to `rootDir`. */
export function parseWorkflowFile(rootDir: string, relPath: string): ParsedWorkflowDocument {
  const normalizedRel = relPath.replace(/\\/g, "/")
  const abs = isAbsolute(relPath) ? relPath : resolve(rootDir, relPath)
  if (!existsSync(abs) || !statSync(abs).isFile()) {
    return {
      file: normalizedRel,
      exists: false,
      sections: [],
      findings: [{ severity: "incident", kind: "broken-link", path: normalizedRel, message: `Declared workflow file missing: ${normalizedRel}` }],
    }
  }
  return parseWorkflowDocumentText(normalizedRel, readFileSync(abs, "utf8"))
}
