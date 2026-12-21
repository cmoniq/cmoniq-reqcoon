import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { hashSrqDefinition, sha256Content } from "./core/hash.js"
import { discoverWorkspaceManifests, loadSystemManifest } from "./core/manifest.js"
import { readArtefactDir, readSrqDir } from "./core/parser.js"
import type { ParsedSrq } from "./core/types.js"
import { expectedRecordId, RECORDS_SCHEMA_VERSION } from "./records/model.js"
import type { RecordsProposalRecord, RecordsProposalTargetKind } from "./records/proposal-model.js"
import { writeRecordsRecord } from "./records/records-connection.js"
import { printResult, reportRefusal } from "./logging/output.js"
import { eventOf } from "./logging/events.js"
import {
  proposeUnknownTargetRefusal,
  proposeWithoutReasonRefusal,
  proposeWithoutTargetRefusal,
  proposeWithoutTextRefusal,
  proposeWrongSystemRefusal,
} from "./cli-refusals.js"
import { readFlag } from "./cli-args.js"

/**
 * The command that proposes a change of a requirement.
 *
 * The developer and the agents propose; the developer decides (SRQ-REQ-049). The command
 * is the way of the agents: it writes a proposal that names the target, the exact new
 * text, the facts it was made on — the hash of the text of today — and the reason of the
 * change. The service of the records keeps the proposal, and it never changes
 * (SRQ-REQ-076).
 *
 * Without the service the proposal goes into the local store of the workspace, and a
 * service that is configured but away takes it into the local outbox until it is back.
 */

/** What the command needs to know about the target of the change. */
interface ProposalTarget {
  /** The kind of the artefact the change is about. */
  readonly kind: RecordsProposalTargetKind
  /** The id of the artefact. */
  readonly id: string
  /** The system the artefact belongs to. */
  readonly system: string
  /** The hash of the text the proposal is made on. */
  readonly facts: string
  /** The hash the new text will have. */
  readonly newHashOf: (newText: string) => string
}

/**
 * Run the command that proposes a change.
 *
 * The target has to be known: a proposal of a requirement nobody knows is a proposal
 * about nothing, and the facts of it cannot be computed.
 */
export async function runProposeCommand(
  rest: readonly string[],
  root: string,
): Promise<number> {
  const targetId = readFlag(rest, "--target")
  const inline = readFlag(rest, "--text")
  const textFile = readFlag(rest, "--text-file")
  const reason = readFlag(rest, "--reason")
  const proposer = readFlag(rest, "--proposer") ?? "cli"
  const systemFlag = readFlag(rest, "--system")

  if (!targetId) {
    reportRefusal(proposeWithoutTargetRefusal(), eventOf("reqcoon", "proposal", "refused"))
    return 2
  }
  if (!inline && !textFile) {
    reportRefusal(proposeWithoutTextRefusal(), eventOf("reqcoon", "proposal", "refused"))
    return 2
  }
  if (!reason) {
    reportRefusal(proposeWithoutReasonRefusal(), eventOf("reqcoon", "proposal", "refused"))
    return 2
  }

  const target = findProposalTarget(root, targetId)
  if (!target) {
    reportRefusal(proposeUnknownTargetRefusal(targetId, root), eventOf("reqcoon", "proposal", "refused"))
    return 2
  }
  if (systemFlag && systemFlag !== target.system) {
    reportRefusal(
      proposeWrongSystemRefusal(targetId, systemFlag, target.system),
      eventOf("reqcoon", "proposal", "refused"),
    )
    return 2
  }

  const newText = textFile ? readFileSync(resolve(textFile), "utf8") : inline ?? ""
  const record = buildProposalRecord({
    system: target.system,
    target: target.id,
    targetKind: target.kind,
    newText,
    facts: target.facts,
    newHash: target.newHashOf(newText),
    proposer,
    reason,
    proposedAt: new Date().toISOString(),
  })

  const result = await writeRecordsRecord("cli", record, { workspaceRoot: root })
  printResult(
    result.outcome === "queued"
      ? `Proposal ${record.id} for ${target.id} waits in the local outbox until the service of the records is back.`
      : `Proposal ${record.id} for ${target.id} stored (${result.outcome}).`,
  )
  return 0
}

/**
 * Build the record of a proposal.
 *
 * The identity of a proposal is its content without the moment it was made: the same
 * proposal made twice is one record, and the moment it was made does not change it.
 */
function buildProposalRecord(options: {
  readonly system: string
  readonly target: string
  readonly targetKind: RecordsProposalTargetKind
  readonly newText: string
  readonly facts: string
  readonly newHash: string
  readonly proposer: string
  readonly reason: string
  readonly proposedAt: string
}): RecordsProposalRecord {
  const content = {
    schemaVersion: RECORDS_SCHEMA_VERSION,
    kind: "proposal" as const,
    system: options.system,
    target: options.target,
    targetKind: options.targetKind,
    newText: options.newText,
    facts: options.facts,
    newHash: options.newHash,
    proposer: options.proposer,
    reason: options.reason,
    proposedAt: options.proposedAt,
  }
  return { id: expectedRecordId(content), ...content }
}

/**
 * Find the artefact a proposal is about.
 *
 * A requirement is a row of a table, an artefact of its own is a file: the facts of the
 * proposal are the hash of the row or of the file, and the hash of the new text is the
 * hash of the row with the new wording or of the new file.
 */
function findProposalTarget(root: string, targetId: string): ProposalTarget | undefined {
  for (const manifestPath of discoverWorkspaceManifests(root)) {
    let manifest
    try {
      manifest = loadSystemManifest(manifestPath)
    } catch {
      // A manifest that cannot be read holds no targets: the other projects keep theirs.
      continue
    }
    for (const srq of readSrqDir(manifest.paths.requirements, manifest.rootDir)) {
      if (srq.id !== targetId) continue
      return {
        kind: "SRQ",
        id: srq.id,
        system: manifest.id,
        facts: hashSrqDefinition(srq),
        newHashOf: (newText: string) => hashSrqDefinition({ ...srq, requirement: newText }),
      }
    }
    const artefacts: readonly (readonly ["PRQ" | "EPI" | "UC", readonly string[]])[] = [
      ["PRQ", manifest.paths.intent],
      ["EPI", manifest.paths.epics],
      ["UC", manifest.paths.useCases],
    ]
    for (const [kind, dirs] of artefacts) {
      for (const item of readArtefactDir(dirs, kind, manifest.rootDir).items.values()) {
        if (item.id !== targetId) continue
        return {
          kind,
          id: item.id,
          system: manifest.id,
          facts: artefactFacts(manifest.rootDir, item.file),
          newHashOf: (newText: string) => sha256Content(newText),
        }
      }
    }
  }
  return undefined
}

/** The hash of the file of an artefact — the facts a proposal of it rests on. */
function artefactFacts(rootDir: string, file: string): string {
  try {
    return sha256Content(readFileSync(resolve(rootDir, file)))
  } catch {
    return ""
  }
}
