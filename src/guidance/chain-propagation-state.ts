/**
 * Per-(program, session) persisted state for Reqcoon chain propagation (`SRQ-RIZ-009`).
 *
 * Tracks pending reads/edits, confirmed surfaced files/orphans/workflows, and in-flight
 * contribution revisions so observe-only hooks, deferred emissions, and failed handoffs never
 * lose a pending file and never suppress a newer batch.
 */
import { createHash } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { xdgStateHome } from "@cmoniq/cmoniq-config"

const STATE_SCHEMA_VERSION = 1

/** One in-flight contribution batch waiting for host delivery confirmation. */
export interface ChainInFlightBatch {
  readonly revision: number
  readonly signature: string
  readonly editKeys: readonly string[]
  readonly readKeys: readonly string[]
  readonly linkedKeys: readonly string[]
  readonly orphanKeys: readonly string[]
  readonly workflowKeys: readonly string[]
}

/** Persisted per-(program, session) chain-propagation state. */
export interface ChainPropagationSessionState {
  readonly schemaVersion: number
  readonly pendingReads: string[]
  readonly pendingEdits: string[]
  readonly surfacedLinked: string[]
  readonly warnedOrphans: string[]
  readonly surfacedWorkflows: string[]
  revision: number
  withdrawnRevision?: number
  inFlightBatches: Record<string, ChainInFlightBatch>
}

export interface ChainStateLocationOptions {
  readonly env?: NodeJS.ProcessEnv
  readonly stateDir?: string
}

export function defaultChainPropagationStateDir(env: NodeJS.ProcessEnv = process.env): string {
  return join(xdgStateHome(env), "reqcoon", "chain-propagation")
}

export function chainStateFilePath(
  program: string,
  session: string,
  options: ChainStateLocationOptions = {},
): string {
  const dir = options.stateDir ?? defaultChainPropagationStateDir(options.env)
  const hash = createHash("sha256").update(`${program}\0${session}`).digest("hex")
  return join(dir, `${hash}.json`)
}

export function emptyChainSessionState(): ChainPropagationSessionState {
  return {
    schemaVersion: STATE_SCHEMA_VERSION,
    pendingReads: [],
    pendingEdits: [],
    surfacedLinked: [],
    warnedOrphans: [],
    surfacedWorkflows: [],
    revision: 0,
    inFlightBatches: {},
  }
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && item.length > 0)
    : []
}

function parseBatch(raw: unknown): ChainInFlightBatch | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined
  const rec = raw as Record<string, unknown>
  if (typeof rec.revision !== "number" || !Number.isInteger(rec.revision) || rec.revision < 1) {
    return undefined
  }
  return {
    revision: rec.revision,
    signature: typeof rec.signature === "string" ? rec.signature : "",
    editKeys: stringList(rec.editKeys),
    readKeys: stringList(rec.readKeys),
    linkedKeys: stringList(rec.linkedKeys),
    orphanKeys: stringList(rec.orphanKeys),
    workflowKeys: stringList(rec.workflowKeys),
  }
}

/** Load persisted chain-propagation state for one `(program, session)`. */
export function loadChainPropagationState(
  program: string,
  session: string,
  options: ChainStateLocationOptions = {},
): ChainPropagationSessionState {
  const file = chainStateFilePath(program, session, options)
  if (!existsSync(file)) return emptyChainSessionState()
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>
    const batches: Record<string, ChainInFlightBatch> = {}
    if (parsed.inFlightBatches && typeof parsed.inFlightBatches === "object") {
      for (const [key, val] of Object.entries(parsed.inFlightBatches as Record<string, unknown>)) {
        const batch = parseBatch(val)
        if (batch) batches[key] = batch
      }
    }
    return {
      schemaVersion: STATE_SCHEMA_VERSION,
      pendingReads: stringList(parsed.pendingReads),
      pendingEdits: stringList(parsed.pendingEdits),
      surfacedLinked: stringList(parsed.surfacedLinked),
      warnedOrphans: stringList(parsed.warnedOrphans),
      surfacedWorkflows: stringList(parsed.surfacedWorkflows),
      revision:
        typeof parsed.revision === "number" && Number.isInteger(parsed.revision) && parsed.revision >= 0
          ? parsed.revision
          : 0,
      ...(typeof parsed.withdrawnRevision === "number" && Number.isInteger(parsed.withdrawnRevision)
        ? { withdrawnRevision: parsed.withdrawnRevision }
        : {}),
      inFlightBatches: batches,
    }
  } catch {
    return emptyChainSessionState()
  }
}

/** Persist chain-propagation state for one `(program, session)`. */
export function saveChainPropagationState(
  program: string,
  session: string,
  state: ChainPropagationSessionState,
  options: ChainStateLocationOptions = {},
): void {
  const file = chainStateFilePath(program, session, options)
  const dir = options.stateDir ?? defaultChainPropagationStateDir(options.env)
  mkdirSync(dir, { recursive: true })
  writeFileSync(file, JSON.stringify(state, null, 2) + "\n", "utf8")
}

/** Delete persisted chain-propagation state on real session end. */
export function clearChainPropagationState(
  program: string,
  session: string,
  options: ChainStateLocationOptions = {},
): void {
  const file = chainStateFilePath(program, session, options)
  try {
    if (existsSync(file)) rmSync(file, { force: true })
  } catch {
    // Best-effort cleanup.
  }
}

function addUnique(list: string[], items: readonly string[]): void {
  for (const item of items) {
    if (!list.includes(item)) list.push(item)
  }
}

/**
 * Reconcile confirmed delivery against in-flight batches.
 *
 * Only batches with `batch.revision <= deliveredRevision` are committed into `surfacedLinked`,
 * `warnedOrphans`, and `surfacedWorkflows` and removed from `pendingEdits`/`pendingReads`.
 */
export function reconcileChainDelivery(
  state: ChainPropagationSessionState,
  deliveredRevision: number | undefined,
  keyOf: (file: string) => string,
): boolean {
  if (deliveredRevision === undefined || !Number.isInteger(deliveredRevision) || deliveredRevision < 1) {
    return false
  }
  let changed = false
  const confirmedEditKeys = new Set<string>()
  const confirmedReadKeys = new Set<string>()

  const entries = Object.entries(state.inFlightBatches).sort(
    ([, a], [, b]) => a.revision - b.revision,
  )
  for (const [revKey, batch] of entries) {
    if (batch.revision > deliveredRevision) continue
    changed = true
    addUnique(state.surfacedLinked, batch.linkedKeys)
    addUnique(state.warnedOrphans, batch.orphanKeys)
    addUnique(state.surfacedWorkflows, batch.workflowKeys)
    for (const key of batch.editKeys) confirmedEditKeys.add(key)
    for (const key of batch.readKeys) confirmedReadKeys.add(key)
    delete state.inFlightBatches[revKey]
  }

  if (confirmedEditKeys.size > 0) {
    for (let i = state.pendingEdits.length - 1; i >= 0; i -= 1) {
      if (confirmedEditKeys.has(keyOf(state.pendingEdits[i]!))) state.pendingEdits.splice(i, 1)
    }
  }
  if (confirmedReadKeys.size > 0) {
    for (let i = state.pendingReads.length - 1; i >= 0; i -= 1) {
      if (confirmedReadKeys.has(keyOf(state.pendingReads[i]!))) state.pendingReads.splice(i, 1)
    }
  }

  return changed
}
