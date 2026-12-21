import { hashArtefactText, hashSrqDefinition } from "./hash.js"
import { discoverWorkspaceManifests, loadSystemManifest } from "./manifest.js"
import { readArtefactDir, readSrqDir } from "./parser.js"
import type { SystemManifest } from "./types.js"

/**
 * The current hash of every target of the workspace.
 *
 * The hash of a requirement is the hash of its definition, the hash of a product
 * requirement, an epic or a use case is the hash of its file. A proposal of a change
 * rests on the hash of the text it was made on, so a target with another hash today is
 * a target whose facts have changed: the proposal is stale and cannot be accepted
 * (SRQ-REQ-074), and a decision that was made against the old facts no longer fits
 * (SRQ-REQ-079).
 *
 * The map is built once and then kept: the hashes of a workspace do not change while a
 * request is answered.
 */
export function currentTargetHashes(workspaceRoot: string): Map<string, string> {
  const hashes = new Map<string, string>()
  for (const manifestPath of discoverWorkspaceManifests(workspaceRoot)) {
    let manifest: SystemManifest
    try {
      manifest = loadSystemManifest(manifestPath)
    } catch {
      // A manifest that cannot be read has no targets: the hashes of the other projects
      // are still the truth about their own targets.
      continue
    }
    for (const srq of readSrqDir(manifest.paths.requirements, manifest.rootDir)) {
      hashes.set(srq.id, hashSrqDefinition(srq))
    }
    const artefacts: readonly (readonly ["PRQ" | "EPI" | "UC", readonly string[]])[] = [
      ["PRQ", manifest.paths.intent],
      ["EPI", manifest.paths.epics],
      ["UC", manifest.paths.useCases],
    ]
    for (const [kind, dirs] of artefacts) {
      for (const item of readArtefactDir(dirs, kind, manifest.rootDir).items.values()) {
        hashes.set(item.id, hashArtefactText(manifest.rootDir, item.file))
      }
    }
  }
  return hashes
}
