import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { readFlag, readFlags } from "./cli-args.js"
import { discoverWorkspaceManifests } from "./core/manifest.js"
import { evaluateWorkspace } from "./core/report.js"
import type { SystemAlignmentReport } from "./core/types.js"
import { eventOf } from "./logging/events.js"
import { getLogger } from "./logging/logger.js"
import { printResult, reportRefusal } from "./logging/output.js"
import { shownSystemVersions } from "./core/shown-versions.js"
import type { RecordsClientId } from "./records/access.js"
import type { RecordsAuditDifference } from "./records/model.js"
import { readRecordsAs, writeRecordsRecord } from "./records/records-connection.js"
import type {
  RecordsAgenticRequirementReview,
  RecordsAuditPhaseReview,
  RecordsCodeQualityReview,
} from "./records/review-model.js"
import {
  buildSessionAuditRecord,
  resolveAuditStartNode,
  SessionAuditError,
} from "./records/session-audit.js"

/**
 * CLI handler for `reqcoon session-audit` (SRQ-REQ-095).
 *
 * Lets interactive coding agents and developers record structured post-implementation
 * `session-audit` stand-in records into `reqcoon`'s records service, local SQLite store,
 * or offline outbox while computing all node hashes deterministically from disk.
 */

const ALLOWED_SESSION_AUDIT_CLIENTS: readonly RecordsClientId[] = ["agents", "cli", "developer"]
const DEFAULT_SESSION_AUDIT_CLIENT: RecordsClientId = "agents"
const DEFAULT_SESSION_AUDITOR = "session-agent"

const ALLOWED_INPUT_KEYS = new Set([
  "project",
  "system",
  "node",
  "startNode",
  "result",
  "confidence",
  "evidence",
  "differences",
  "requirementReview",
  "codeQuality",
  "auditPhases",
  "auditor",
  "auditedAt",
  "model",
  "sessionId",
  "requestId",
])

const FORBIDDEN_INPUT_KEYS = new Set(["id", "kind", "nodes", "schemaVersion", "systemVersionId"])

interface RawSessionAuditInput {
  readonly project?: string
  readonly system?: string
  readonly node?: string
  readonly startNode?: string
  readonly result?: string
  readonly confidence?: number
  readonly evidence?: string
  readonly differences?: readonly RecordsAuditDifference[]
  readonly requirementReview?: RecordsAgenticRequirementReview
  readonly codeQuality?: readonly (Omit<RecordsCodeQualityReview, "fileHash"> & {
    readonly fileHash?: string
  })[]
  readonly auditPhases?: readonly RecordsAuditPhaseReview[]
  readonly auditor?: string
  readonly auditedAt?: string
  readonly model?: string
  readonly sessionId?: string
  readonly requestId?: string
}

function refusal(cause: string, wayOut: string): string {
  return [
    "REFUSED: reqcoon session-audit did not record an audit.",
    `  ${cause}`,
    `  ${wayOut}`,
  ].join("\n")
}

function readInputPayload(inputFlag: string | undefined): RawSessionAuditInput {
  if (!inputFlag) return {}
  let rawText: string
  try {
    rawText = inputFlag === "-" ? readFileSync(0, "utf8") : readFileSync(resolve(inputFlag), "utf8")
  } catch (err) {
    throw new SessionAuditError(
      `Could not read --input "${inputFlag}": ${err instanceof Error ? err.message : String(err)}`,
    )
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(rawText) as unknown
  } catch (err) {
    throw new SessionAuditError(
      `Invalid JSON in --input "${inputFlag}": ${err instanceof Error ? err.message : String(err)}`,
    )
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new SessionAuditError(`--input "${inputFlag}" must contain a JSON object.`)
  }
  const obj = parsed as Record<string, unknown>
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_INPUT_KEYS.has(key)) {
      throw new SessionAuditError(
        `Field "${key}" cannot be supplied in --input; reqcoon derives ${key} deterministically.`,
      )
    }
    if (!ALLOWED_INPUT_KEYS.has(key)) {
      throw new SessionAuditError(
        `Unknown field "${key}" in --input (allowed: ${[...ALLOWED_INPUT_KEYS].join(", ")}).`,
      )
    }
  }
  return obj as RawSessionAuditInput
}

function resolveTargetSystem(
  root: string,
  projectId: string | undefined,
  nodeId: string,
  records: Awaited<ReturnType<typeof readRecordsAs>>,
): { readonly system: SystemAlignmentReport; readonly workspaceSystems: readonly SystemAlignmentReport[] } {
  const manifestPaths = discoverWorkspaceManifests(root)
  if (manifestPaths.length === 0) {
    throw new SessionAuditError(`No reqcoon project manifests found under "${root}".`)
  }
  const report = evaluateWorkspace(root, manifestPaths, undefined, records)
  if (projectId) {
    const matched = report.systems.find((sys) => sys.id === projectId)
    if (matched) return { system: matched, workspaceSystems: report.systems }
    const known = report.systems.map((sys) => sys.id)
    throw new SessionAuditError(
      `Unknown project "${projectId}" under "${root}" (known: ${known.join(", ")}).`,
    )
  }
  const matches = report.systems.filter((sys) => Boolean(resolveAuditStartNode(sys, nodeId)))
  if (matches.length === 1) return { system: matches[0]!, workspaceSystems: report.systems }
  if (matches.length === 0) {
    throw new SessionAuditError(`No project under "${root}" knows audit node "${nodeId}".`)
  }
  throw new SessionAuditError(
    `Audit node "${nodeId}" matches multiple projects (${matches.map((m) => m.id).join(", ")}); pass --project <id>.`,
  )
}

function parseClient(raw: string | undefined): RecordsClientId {
  if (!raw) return DEFAULT_SESSION_AUDIT_CLIENT
  if (ALLOWED_SESSION_AUDIT_CLIENTS.includes(raw as RecordsClientId)) {
    return raw as RecordsClientId
  }
  throw new SessionAuditError(
    `Client "${raw}" may not write session-audit records (allowed: ${ALLOWED_SESSION_AUDIT_CLIENTS.join(", ")}).`,
  )
}

function parseConfidence(flag: string | undefined, inputVal: number | undefined): number {
  if (flag !== undefined) {
    const num = Number(flag)
    if (!Number.isFinite(num) || num < 0 || num > 100) {
      throw new SessionAuditError(`Invalid --confidence "${flag}" (expected a number from 0 to 100).`)
    }
    return num
  }
  if (typeof inputVal === "number" && Number.isFinite(inputVal) && inputVal >= 0 && inputVal <= 100) {
    return inputVal
  }
  throw new SessionAuditError("Missing --confidence <0-100> (or confidence in --input JSON).")
}

/** Run `reqcoon session-audit`. Returns exit code `0` on success or `2` on refusal. */
export async function runSessionAuditCommand(
  rest: readonly string[],
  root: string,
  writeOut: (text: string) => Promise<void>,
): Promise<number> {
  const asJson = rest.includes("--json")
  const dryRun = rest.includes("--dry-run")
  const usage =
    "Run: reqcoon session-audit --node <ID|path> --result <aligned|drifted> --confidence <0-100> --evidence <text> [--project <id>] [--input <file.json|->] [--dry-run] [--json]"

  try {
    if (
      rest.includes("--system-version") ||
      rest.some((arg) => arg.startsWith("--system-version="))
    ) {
      throw new SessionAuditError(
        'Flag "--system-version" is not accepted; reqcoon derives systemVersionId deterministically from matching stored snapshots.',
      )
    }
    const payload = readInputPayload(readFlag(rest, "--input"))
    const nodeId = readFlag(rest, "--node") ?? payload.node ?? payload.startNode
    if (!nodeId) {
      reportRefusal(refusal("Missing --node <ID|path>.", usage), eventOf("reqcoon", "session_audit", "refused"))
      return 2
    }
    const resultRaw = readFlag(rest, "--result") ?? payload.result
    if (resultRaw !== "aligned" && resultRaw !== "drifted") {
      reportRefusal(
        refusal(`Invalid or missing --result "${resultRaw ?? ""}" (expected aligned or drifted).`, usage),
        eventOf("reqcoon", "session_audit", "refused"),
      )
      return 2
    }
    const confidence = parseConfidence(readFlag(rest, "--confidence"), payload.confidence)
    const evidence = readFlag(rest, "--evidence") ?? payload.evidence
    if (evidence === undefined || evidence.trim() === "") {
      reportRefusal(refusal("Missing non-empty --evidence <text>.", usage), eventOf("reqcoon", "session_audit", "refused"))
      return 2
    }
    const clientId = parseClient(readFlag(rest, "--client"))
    const projectId = readFlag(rest, "--project") ?? readFlag(rest, "--system") ?? payload.project ?? payload.system
    const differenceFlags = readFlags(rest, "--difference")
    const differences: readonly RecordsAuditDifference[] =
      differenceFlags.length > 0
        ? differenceFlags.map((text) => ({ evidence: text, nodes: [nodeId] }))
        : (payload.differences ?? [])
    const auditor = readFlag(rest, "--auditor") ?? payload.auditor ?? DEFAULT_SESSION_AUDITOR
    const model = readFlag(rest, "--model") ?? payload.model
    const sessionId = readFlag(rest, "--session") ?? payload.sessionId
    const requestId = readFlag(rest, "--request") ?? payload.requestId

    // The binding to the version of the checkout compares the audited nodes with its snapshot.
    const records = await readRecordsAs(clientId, {
      workspaceRoot: root,
      shownVersions: shownSystemVersions(root),
    })
    const { system, workspaceSystems } = resolveTargetSystem(root, projectId, nodeId, records)
    const record = buildSessionAuditRecord({
      system,
      workspaceSystems,
      startNode: nodeId,
      result: resultRaw,
      confidence,
      evidence,
      differences,
      ...(payload.requirementReview ? { requirementReview: payload.requirementReview } : {}),
      ...(payload.codeQuality ? { codeQuality: payload.codeQuality } : {}),
      ...(payload.auditPhases ? { auditPhases: payload.auditPhases } : {}),
      auditor,
      ...(payload.auditedAt ? { auditedAt: payload.auditedAt } : {}),
      ...(model ? { model } : {}),
      ...(sessionId ? { sessionId } : {}),
      ...(requestId ? { requestId } : {}),
      records,
    })

    if (dryRun) {
      if (asJson) {
        await writeOut(`${JSON.stringify({ dryRun: true, outcome: "dry-run", record }, null, 2)}\n`)
      } else {
        printResult(
          `Dry run: session-audit ${record.id} for ${record.system} ${record.startNode} (${record.result}, ${record.confidence}%, ${record.nodes.length} node(s))`,
        )
      }
      return 0
    }

    const delivery = await writeRecordsRecord(clientId, record, { workspaceRoot: root })
    getLogger().info(`recorded session-audit ${record.id}`, {
      event: eventOf("reqcoon", "session_audit", "noted"),
      system: record.system,
      node: record.startNode,
      result: record.result,
      confidence: record.confidence,
      outcome: delivery.outcome,
    })
    if (asJson) {
      await writeOut(`${JSON.stringify({ dryRun: false, outcome: delivery.outcome, record: delivery.record }, null, 2)}\n`)
    } else {
      const statusText =
        delivery.outcome === "queued"
          ? "waits in the local outbox until the records service is back"
          : `stored (${delivery.outcome})`
      printResult(
        `Session audit ${record.id} for ${record.system} ${record.startNode} (${record.result}, ${record.confidence}%) ${statusText}.`,
      )
    }
    return 0
  } catch (err) {
    if (err instanceof SessionAuditError) {
      reportRefusal(refusal(err.message, usage), eventOf("reqcoon", "session_audit", "refused"))
      return 2
    }
    throw err
  }
}
