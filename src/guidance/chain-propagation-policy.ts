/**
 * Pure chain-propagation builder and bounded contribution-fact formatter owned by Reqcoon
 * (`SRQ-RIZ-009`).
 */
import {
  CARRIES_THE_REQUIREMENT,
  canonicalFileKey,
  indexWorkspaceSystems,
  isInTrackedSurface,
  isOwnedByNestedSystem,
  manifestOf,
  resolveInSystem,
  workflowsForFile,
  type SystemIndex,
} from "./chain-index.js"
import {
  normalizePath,
  parseReport,
  type ChainReport,
  type ChainSrq,
} from "./chain-report.js"
import {
  formatWorkflowHintLines,
  workflowSessionKey,
  type ChainWorkflowRef,
} from "./workflow-hints.js"

/** Maximum UTF-8 bytes per individual fact line (stays safely below contract limit 512 B). */
export const MAX_FACT_LINE_BYTES = 460
/** Maximum number of fact lines in one contribution array (contract limit: 32). */
export const MAX_FACT_LINE_ITEMS = 28
/** Maximum combined UTF-8 bytes across `lines` in one contribution (contract total: 4096 B). */
export const MAX_FACT_LINES_TOTAL_BYTES = 3000

/** One artefact of the chain, named in the guidance. */
export interface ChainArtefactRef {
  readonly id: string
  readonly title?: string
  readonly file?: string
}

/** The requirement chain a touched file belongs to. */
export interface ChainLink {
  readonly system: string
  readonly srq: ChainSrq
  readonly ucs: readonly ChainArtefactRef[]
  readonly epics: readonly ChainArtefactRef[]
  readonly prqs: readonly ChainArtefactRef[]
  readonly tests: readonly string[]
  readonly docs: readonly string[]
}

/** A touched file that no requirement claims. */
export interface ChainOrphan {
  readonly system: string
  readonly path: string
  readonly confirmed: boolean
  readonly manifest: string
}

/** Rendered chain propagation instruction for touched files. */
export interface ChainPropagationInstruction {
  readonly text: string
  readonly lines: readonly string[]
  readonly summary: string
  readonly links: readonly ChainLink[]
  readonly workflows: readonly ChainWorkflowRef[]
  readonly orphans: readonly ChainOrphan[]
}

/** Whether the chain instruction is rendered for a read or an edit. */
export type ChainTouchMode = "read" | "edit"

export interface ChainPropagationBuildOptions {
  readonly mode?: ChainTouchMode
  readonly excludeWorkflowKeys?: ReadonlySet<string>
}

export function buildLink(index: SystemIndex, srq: ChainSrq): ChainLink {
  const ucs: ChainArtefactRef[] = []
  const epics: ChainArtefactRef[] = []
  const prqs: ChainArtefactRef[] = []

  for (const ucId of srq.serves ?? []) {
    const uc = index.ucs.get(ucId)
    if (!uc) continue
    ucs.push({ id: uc.id, title: uc.title, file: uc.file })
    for (const epicId of uc.epics ?? []) {
      const epic = index.epics.get(epicId)
      if (!epic) continue
      if (!epics.some((e) => e.id === epic.id)) {
        epics.push({ id: epic.id, title: epic.title, file: epic.file })
      }
      for (const prq of index.system.prqs ?? []) {
        if ((prq.epics ?? []).some((e) => e.id === epic.id) && !prqs.some((p) => p.id === prq.id)) {
          prqs.push({ id: prq.id, title: prq.title, file: prq.file })
        }
      }
    }
    for (const prqId of uc.prqs ?? []) {
      const prq = index.prqs.get(prqId)
      if (prq && !prqs.some((p) => p.id === prq.id)) {
        prqs.push({ id: prq.id, title: prq.title, file: prq.file })
      }
    }
  }

  return {
    system: index.name,
    srq,
    ucs,
    epics,
    prqs,
    tests: (srq.tests ?? []).map((t) => normalizePath(t.path)),
    docs: (srq.docs ?? []).map((d) => normalizePath(d.path)),
  }
}

/** Truncate a string to fit within a UTF-8 byte ceiling cleanly. */
export function truncateUtf8(text: string, maxBytes: number): string {
  if (Buffer.byteLength(text, "utf8") <= maxBytes) return text
  const suffix = "…"
  const budget = Math.max(0, maxBytes - Buffer.byteLength(suffix, "utf8"))
  let lo = 0
  let hi = text.length
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (Buffer.byteLength(text.slice(0, mid), "utf8") <= budget) lo = mid
    else hi = mid - 1
  }
  return `${text.slice(0, lo).trimEnd()}${suffix}`
}

/** Bound an array of fact lines to fit safely inside contribution contract size limits. */
export function boundedFactLines(rawLines: readonly string[]): string[] {
  const out: string[] = []
  let totalBytes = 0
  for (let i = 0; i < rawLines.length; i += 1) {
    const line = truncateUtf8(rawLines[i]!, MAX_FACT_LINE_BYTES)
    const lineBytes = Buffer.byteLength(line, "utf8")
    const remaining = rawLines.length - i
    const isLastSlot = out.length >= MAX_FACT_LINE_ITEMS - 1
    if (isLastSlot && remaining > 1) {
      out.push(`… (+${remaining} more line(s); inspect with reqcoon show)`)
      break
    }
    if (totalBytes + lineBytes > MAX_FACT_LINES_TOTAL_BYTES) {
      if (out.length < MAX_FACT_LINE_ITEMS) {
        out.push(`… (+${remaining} more line(s); inspect with reqcoon show)`)
      }
      break
    }
    out.push(line)
    totalBytes += lineBytes
  }
  return out
}

function truncateChars(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`
}

function renderChain(link: ChainLink): string {
  const parts: string[] = []
  for (const prq of link.prqs) parts.push(prq.id)
  for (const epic of link.epics) parts.push(epic.id)
  for (const uc of link.ucs) parts.push(uc.id)
  parts.push(link.srq.id)
  return parts.join(" → ")
}

/**
 * Build the chain propagation instruction for touched files.
 *
 * Returns `undefined` when touched files belong to no tracked project or have no unsurfaced
 * chains, workflows, or internal orphans.
 */
export function buildChainPropagationInstruction(
  touched: string | readonly string[],
  report: ChainReport | string,
  options: ChainPropagationBuildOptions = {},
): ChainPropagationInstruction | undefined {
  const mode: ChainTouchMode = options.mode ?? "edit"
  const files = (typeof touched === "string" ? [touched] : [...touched])
    .map(normalizePath)
    .filter((f) => f.length > 0)
  if (files.length === 0) return undefined

  const parsed = parseReport(report)
  const indexes = indexWorkspaceSystems(parsed.systems ?? [])
  const links: ChainLink[] = []
  const workflows: ChainWorkflowRef[] = []
  const orphans: ChainOrphan[] = []
  const seenLinks = new Set<string>()
  const seenWorkflows = new Set<string>()
  const seenOrphans = new Set<string>()
  const touchedSystemIds = new Set<string>()
  const excludeWorkflowKeys = options.excludeWorkflowKeys

  for (const file of files) {
    for (const index of indexes) {
      const resolved = resolveInSystem(file, index, parsed.workspaceRoot)
      if (!resolved) continue

      if (resolved.known) {
        touchedSystemIds.add(index.id)
        const claims = index.byFile.get(resolved.known) ?? []
        for (const claim of claims) {
          const carries = [...claim.kinds].some((kind) => CARRIES_THE_REQUIREMENT.has(kind))
          if (!carries) continue
          const key = `${index.id}|${claim.srq.id}`
          if (seenLinks.has(key)) continue
          seenLinks.add(key)
          links.push(buildLink(index, claim.srq))
        }

        const fileWorkflows = workflowsForFile(index, resolved.known, claims)
        for (const wf of fileWorkflows) {
          const wfKey = workflowSessionKey(wf)
          if (excludeWorkflowKeys?.has(wfKey) || seenWorkflows.has(wfKey)) continue
          seenWorkflows.add(wfKey)
          workflows.push(wf)
        }

        if (
          claims.length > 0 ||
          fileWorkflows.length > 0 ||
          index.workflowIndex.workflowDocFiles.has(resolved.known)
        ) {
          continue
        }
      }

      if (mode === "read") continue
      if (index.mode !== "internal") continue
      const rel =
        resolved.known ?? resolved.candidates.find((c) => isInTrackedSurface(index, c))
      if (!rel) continue
      if (isOwnedByNestedSystem(index, rel, indexes)) continue
      const key = `${index.id}|${rel}`
      if (seenOrphans.has(key)) continue
      seenOrphans.add(key)
      orphans.push({
        system: index.name,
        path: rel,
        confirmed: index.orphanFiles.has(rel),
        manifest: manifestOf(index, parsed.workspaceRoot),
      })
    }
  }

  workflows.sort((a, b) => {
    const byId = a.id.localeCompare(b.id)
    return byId !== 0 ? byId : a.systemId.localeCompare(b.systemId)
  })

  if (links.length === 0 && workflows.length === 0 && orphans.length === 0) return undefined

  const bodyLines: string[] = []
  for (const link of links) {
    const state = link.srq.alignmentState ? ` (${link.srq.alignmentState})` : ""
    const requirement = link.srq.requirement ? ` — ${truncateChars(link.srq.requirement, 140)}` : ""
    bodyLines.push(`- ${link.srq.id}${state}${requirement}`)
    bodyLines.push(`  chain: ${renderChain(link)}`)
    if (link.tests.length > 0) bodyLines.push(`  linked test(s): ${link.tests.join(", ")}`)
    if (link.docs.length > 0) bodyLines.push(`  linked doc(s): ${link.docs.join(", ")}`)
  }
  for (const orphan of orphans) {
    const kind = orphan.confirmed ? "orphan" : "unlinked"
    const why = orphan.confirmed
      ? "reqcoon's reverse view lists it as an implementation file that no requirement claims."
      : "no requirement claims it, and reqcoon's reverse view does not list it either."
    bodyLines.push(`- ${kind} file in the internal project ${orphan.system}: ${orphan.path} — ${why}`)
    bodyLines.push(`  link it in ${orphan.manifest} (impl / test / doc) or document why it exists.`)
  }
  bodyLines.push(...formatWorkflowHintLines(workflows, { touchedSystemIds }).lines)

  const touchedList = files.join(", ")
  const heading =
    links.length > 0
      ? mode === "read"
        ? `Requirement chain — reading ${touchedList} touches the chain:`
        : `Requirement chain — the edit of ${touchedList} touches the chain:`
      : workflows.length > 0 && orphans.length === 0
        ? mode === "read"
          ? `Affected workflows — reading ${touchedList} touches:`
          : `Affected workflows — the edit of ${touchedList} touches:`
        : `Requirement chain — the edit of ${touchedList} belongs to no chain:`
  const closing =
    links.length > 0
      ? mode === "read"
        ? ["Inspect governing requirements with `reqcoon show <ID> --chain --tests` before changing this file."]
        : [
            "Move the whole chain with the edit, or say why this edit leaves the chain unchanged.",
            ...(orphans.length > 0
              ? ["Link every file that no requirement claims, or say why it needs none."]
              : []),
          ]
      : workflows.length > 0 && orphans.length === 0
        ? mode === "read"
          ? ["Inspect affected workflows with `reqcoon show <WF-ID>` before changing this file."]
          : ["Verify affected workflow proof tests and update WORKFLOWS.md if the flow changed."]
        : ["Link every file that no requirement claims, or say why it needs none."]

  const allLines = [heading, ...bodyLines, ...closing]
  const workflowSuffix =
    workflows.length > 0 ? `; workflows: ${workflows.map((w) => w.id).join(", ")}` : ""
  const summary =
    links.length > 0
      ? `Requirement chain: ${links.map((l) => l.srq.id).join(", ")}${workflowSuffix}`
      : workflows.length > 0 && orphans.length === 0
        ? `Affected workflows: ${workflows.map((w) => w.id).join(", ")}`
        : `Requirement chain: ${orphans.length} unlinked file(s)${workflowSuffix}`

  return { text: allLines.join("\n"), lines: allLines, summary, links, workflows, orphans }
}

/** Files deduplicated by canonical project/worktree identity rather than raw path spelling. */
export class TouchedFiles {
  constructor(
    private readonly indexes: readonly SystemIndex[],
    private readonly workspaceRoot: string | undefined,
  ) {}

  key(file: string): string {
    return canonicalFileKey(file, this.indexes, this.workspaceRoot)
  }

  holds(list: readonly string[], file: string): boolean {
    const key = this.key(file)
    return list.some((entry) => this.key(entry) === key || entry === key)
  }

  note(list: string[], file: string): void {
    if (this.holds(list, file)) return
    list.push(file)
  }
}
