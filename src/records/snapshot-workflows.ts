import { sha256Content } from "../core/hash.js"
import { parseWorkflowDocumentText } from "../core/workflows.js"
import { pathTypeAtCommit, readFileAtCommit, readTextAtCommit } from "./git.js"
import { RECORDS_SNAPSHOT_NODE_KINDS, type RecordsSnapshotNode } from "./model.js"

/** Mutable snapshot node during assembly before link sorting. */
export type MutableSnapshotNode = {
  id: string
  kind: RecordsSnapshotNode["kind"]
  hash: string
  text?: string
  termsHash?: string
  links?: string[]
}

/**
 * Append committed multi-kind workflow nodes (`paths.workflows`, SRQ-REQ-097) into a
 * system-version snapshot.
 *
 * Stores logical workflow metadata and declared `Connections` triples from Git — never
 * machine-local `place` or live `checkConnections()` verdicts (SRQ-REQ-007).
 */
export function appendWorkflowSnapshotNodes(input: {
  readonly repoDir: string
  readonly sha: string
  readonly manifestRoot: string
  readonly workflowPaths: readonly string[]
  readonly nodes: MutableSnapshotNode[]
  readonly knownIds: Set<string>
  readonly repoPath: (root: string, path: string) => string
  readonly isSafeRelativeRef: (path: string) => boolean
  readonly connect: (from: string, to: string) => void
}): void {
  const {
    repoDir,
    sha,
    manifestRoot,
    workflowPaths,
    nodes,
    knownIds,
    repoPath,
    isSafeRelativeRef,
    connect,
  } = input

  for (const wfRelPath of workflowPaths) {
    if (!isSafeRelativeRef(wfRelPath)) continue
    const fullWfPath = repoPath(manifestRoot, wfRelPath)
    if (pathTypeAtCommit(repoDir, sha, fullWfPath) !== "file") continue
    const wfText = readTextAtCommit(repoDir, sha, fullWfPath)
    const parsedDoc = parseWorkflowDocumentText(wfRelPath, wfText)
    for (const section of parsedDoc.sections) {
      if (knownIds.has(section.id)) continue
      const summaryLines = [
        `[${section.kind}] ${section.title}`,
        `File: ${section.file}:${section.startLine}-${section.endLine}`,
        ...(section.tracesTo.length > 0 ? [`Traces to: ${section.tracesTo.join(", ")}`] : []),
        ...(section.connections.length > 0
          ? [`Connections: ${section.connections.map((c) => `${c.from} -> ${c.to} (${c.type})`).join(", ")}`]
          : []),
        ...(section.mapView ? [`Map view: ${section.mapView}`] : []),
      ]
      nodes.push({
        id: section.id,
        kind: RECORDS_SNAPSHOT_NODE_KINDS.workflow,
        hash: section.workflowHash,
        text: summaryLines.join("\n"),
      })
      knownIds.add(section.id)
      for (const reqId of section.tracesTo) {
        if (!knownIds.has(reqId)) continue
        connect(section.id, reqId)
        connect(reqId, section.id)
      }
      for (const proofRel of section.proofPaths) {
        if (!isSafeRelativeRef(proofRel)) continue
        const fullProof = repoPath(manifestRoot, proofRel)
        if (pathTypeAtCommit(repoDir, sha, fullProof) !== "file") continue
        if (!knownIds.has(fullProof)) {
          const proofBytes = readFileAtCommit(repoDir, sha, fullProof)
          nodes.push({
            id: fullProof,
            kind: RECORDS_SNAPSHOT_NODE_KINDS.test,
            hash: sha256Content(proofBytes),
          })
          knownIds.add(fullProof)
        }
        connect(section.id, fullProof)
        connect(fullProof, section.id)
      }
    }
  }
}
