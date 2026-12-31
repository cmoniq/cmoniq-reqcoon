/**
 * The search of a workspace: the requirements whose text, state or path answers the
 * question.
 *
 * The search is one thing — it is what `reqcoon search` answers — and it lives in a
 * module of its own, so that the query of a workspace stays a query.
 */

import { relative, resolve } from "node:path"
import { ontologyConcept, ontologyWarning } from "./ontology.js"
import { collectSystemEpics, collectSystemUcs } from "./chain.js"
import { evaluateWorkspace } from "./report.js"
import type { SearchMatch, SearchRequirementsOptions, SearchRequirementsResult } from "./query-types.js"
import type { SystemAlignmentReport, WorkspaceAlignmentReport } from "./types.js"

function normalizePathNeedle(raw: string): string {
  return raw.replace(/\\/g, "/").replace(/^\.\//, "").trim().toLowerCase()
}

function pathMatches(candidate: string, needle: string, workspaceRelativeCandidate?: string): boolean {
  const norm = normalizePathNeedle(candidate)
  if (norm === needle || norm.endsWith(`/${needle}`) || norm.includes(needle)) return true
  if (workspaceRelativeCandidate) {
    const wsNorm = normalizePathNeedle(workspaceRelativeCandidate)
    if (wsNorm === needle || wsNorm.endsWith(`/${needle}`) || wsNorm.includes(needle)) return true
  }
  return false
}

function workspaceRelativePath(workspaceRoot: string, systemRootDir: string, candidate: string): string | undefined {
  const rel = relative(workspaceRoot, resolve(systemRootDir, candidate)).replace(/\\/g, "/")
  return rel.startsWith("..") ? undefined : rel
}

function tokenizeQuery(query: string): string[] {
  return query
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean)
}

function matchTokens(haystack: string, tokens: readonly string[]): boolean {
  if (tokens.length === 0) return true
  const lower = haystack.toLowerCase()
  return tokens.every((t) => lower.includes(t))
}

export function filterSystems(
  report: WorkspaceAlignmentReport,
  project?: string,
  allowProjects?: ReadonlySet<string>,
): SystemAlignmentReport[] {
  return report.systems.filter((sys) => {
    if (allowProjects && !allowProjects.has(sys.id)) return false
    if (project && sys.id !== project) return false
    return true
  })
}

export function searchRequirements(
  workspaceRoot: string,
  options: SearchRequirementsOptions = {},
): SearchRequirementsResult {
  const report = evaluateWorkspace(workspaceRoot)
  const systems = filterSystems(report, options.project, options.allowProjects)
  const tokens = options.query ? tokenizeQuery(options.query) : []
  const pathNeedle = options.path ? normalizePathNeedle(options.path) : undefined
  const limit = Math.max(1, Math.min(200, Math.floor(options.limit ?? 40)))

  const ontology = report.ontology
  const concept = tokens.length && (!options.kind || options.kind === "SRQ")
    ? ontologyConcept(ontology, options.query ?? "")
    : undefined
  const scored: Array<{ score: number; match: SearchMatch }> = []

  for (const sys of systems) {
    const ucs = collectSystemUcs(sys)
    const epics = collectSystemEpics(sys)
    const matchesSysPath = (candidate: string, needle: string): boolean =>
      pathMatches(candidate, needle, workspaceRelativePath(workspaceRoot, sys.rootDir, candidate))

    // Reverse path index for this system (code, unit/deployment tests, docs, element docs, references, specs)
    const srqIdsByPath = new Set<string>()
    const ucIdsByPath = new Set<string>()
    const prqIdsByPath = new Set<string>()
    if (pathNeedle) {
      for (const srq of sys.srqs) {
        const allPaths = [...srq.impl, ...srq.tests, ...srq.docs, ...srq.references].map((f) => f.path)
        if (allPaths.some((p) => matchesSysPath(p, pathNeedle)) || matchesSysPath(srq.file, pathNeedle)) {
          srqIdsByPath.add(srq.id)
          for (const ucId of srq.serves) ucIdsByPath.add(ucId)
        }
      }
      for (const el of sys.elements ?? []) {
        if (matchesSysPath(el.sourceFile, pathNeedle) || pathMatches(el.id, pathNeedle)) {
          for (const ucId of el.claimedBy) ucIdsByPath.add(ucId)
        }
      }
      for (const epic of epics) {
        if (
          matchesSysPath(epic.file, pathNeedle) ||
          epic.references.some((f) => matchesSysPath(f.path, pathNeedle))
        ) {
          for (const prqId of epic.prqs) prqIdsByPath.add(prqId)
          for (const uc of epic.ucs) ucIdsByPath.add(uc.id)
        }
      }
      for (const uc of ucs) {
        if (
          matchesSysPath(uc.file, pathNeedle) ||
          uc.realised.some((r) => matchesSysPath(r, pathNeedle)) ||
          uc.references.some((f) => matchesSysPath(f.path, pathNeedle))
        ) {
          ucIdsByPath.add(uc.id)
        }
      }
      for (const ownerSys of report.systems) {
        if (options.allowProjects && !options.allowProjects.has(ownerSys.id)) continue
        const canTraceIntoSys =
          ownerSys.id === sys.id || ownerSys.dependencies.some((dep) => dep.target === sys.id)
        if (!canTraceIntoSys) continue
        const matchesOwnerPath = (candidate: string, needle: string): boolean =>
          pathMatches(candidate, needle, workspaceRelativePath(workspaceRoot, ownerSys.rootDir, candidate))
        for (const wf of ownerSys.workflows ?? []) {
          const wfPathHit =
            matchesOwnerPath(wf.file, pathNeedle) ||
            wf.proofs.some((p) => matchesOwnerPath(p.path, pathNeedle))
          if (!wfPathHit) continue
          for (const reqId of wf.tracesTo) {
            if (reqId.startsWith("SRQ-")) srqIdsByPath.add(reqId)
            else if (reqId.startsWith("UC-")) ucIdsByPath.add(reqId)
            else if (reqId.startsWith("PRQ-")) prqIdsByPath.add(reqId)
          }
        }
      }
    }

    if (!options.kind || options.kind === "VIS") {
      for (const vision of sys.visions) {
        if (
          pathNeedle &&
          !matchesSysPath(vision.file, pathNeedle) &&
          !vision.references.some((f) => matchesSysPath(f.path, pathNeedle))
        ) {
          continue
        }
        const refPaths = vision.references.map((f) => f.path).join(" ")
        const hay = `${vision.id} ${vision.title} ${vision.file} ${refPaths}`
        if (!matchTokens(hay, tokens)) continue
        const matchedOn: string[] = []
        if (pathNeedle) matchedOn.push("path")
        if (tokens.length && tokens.some((t) => vision.id.toLowerCase().includes(t))) matchedOn.push("id")
        if (tokens.length && tokens.some((t) => vision.title.toLowerCase().includes(t))) matchedOn.push("title")
        const score = (matchedOn.includes("id") ? 10 : 0) + (matchedOn.includes("title") ? 5 : 0) + (pathNeedle ? 3 : 0)
        scored.push({
          score,
          match: {
            project: sys.id,
            kind: "VIS",
            id: vision.id,
            summary: vision.title,
            state: vision.draftState,
            file: vision.file,
            matchedOn,
          },
        })
      }
    }

    if (!options.kind || options.kind === "PRQ") {
      for (const prq of sys.prqs) {
        if (pathNeedle) {
          const prqUcIds = [
            ...prq.directUcs.map((u) => u.id),
            ...prq.epics.flatMap((e) => e.ucs.map((u) => u.id)),
          ]
          const hit =
            matchesSysPath(prq.file, pathNeedle) ||
            prq.references.some((f) => matchesSysPath(f.path, pathNeedle)) ||
            prqIdsByPath.has(prq.id) ||
            prqUcIds.some((id) => ucIdsByPath.has(id))
          if (!hit) continue
        }
        const prqRefPaths = prq.references.map((f) => f.path).join(" ")
        const hay = `${prq.id} ${prq.title} ${prq.file} ${prqRefPaths}`
        if (!matchTokens(hay, tokens)) continue
        const matchedOn: string[] = []
        if (pathNeedle) matchedOn.push("path")
        if (tokens.length && tokens.some((t) => prq.id.toLowerCase().includes(t))) matchedOn.push("id")
        if (tokens.length && tokens.some((t) => prq.title.toLowerCase().includes(t))) matchedOn.push("title")
        const score = (matchedOn.includes("id") ? 10 : 0) + (matchedOn.includes("title") ? 5 : 0) + (pathNeedle ? 3 : 0)
        scored.push({
          score,
          match: {
            project: sys.id,
            kind: "PRQ",
            id: prq.id,
            summary: prq.title,
            state: prq.rollup.state,
            file: prq.file,
            matchedOn,
            textHash: prq.textHash,
          },
        })
      }
    }

    if (!options.kind || options.kind === "UC") {
      for (const uc of ucs) {
        if (pathNeedle && !ucIdsByPath.has(uc.id)) continue
        const ucRefPaths = uc.references.map((f) => f.path).join(" ")
        const hay = `${uc.id} ${uc.title} ${uc.file} ${uc.realised.join(" ")} ${uc.needs} ${ucRefPaths}`
        if (!matchTokens(hay, tokens)) continue
        const matchedOn: string[] = []
        if (pathNeedle) matchedOn.push("path")
        if (tokens.length && tokens.some((t) => uc.id.toLowerCase().includes(t))) matchedOn.push("id")
        if (tokens.length && tokens.some((t) => uc.title.toLowerCase().includes(t))) matchedOn.push("title")
        if (tokens.length && matchedOn.length === 0) matchedOn.push("realised")
        const score = (matchedOn.includes("id") ? 10 : 0) + (matchedOn.includes("title") ? 5 : 0) + (pathNeedle ? 4 : 0)
        scored.push({
          score,
          match: {
            project: sys.id,
            kind: "UC",
            id: uc.id,
            summary: uc.title,
            state: uc.rollup.state,
            file: uc.file,
            matchedOn,
            textHash: uc.textHash,
          },
        })
      }
    }

    if (!options.kind || options.kind === "SRQ") {
      for (const srq of sys.srqs) {
        if (pathNeedle && !srqIdsByPath.has(srq.id)) continue
        const linkedPaths = [...srq.impl, ...srq.tests, ...srq.docs, ...srq.references].map((f) => f.path).join(" ")
        const hay = `${srq.id} ${srq.area} ${srq.requirement} ${srq.verification} ${srq.serves.join(" ")} ${srq.file} ${linkedPaths}`
        const viaConcept = concept?.srqs.includes(srq.id)
        const viaText = matchTokens(hay, tokens)
        if (!viaConcept && !viaText) continue
        const matchedOn: string[] = []
        if (pathNeedle) matchedOn.push("path")
        if (viaConcept) matchedOn.push("concept")
        if (viaText && tokens.length) {
          if (tokens.some(t => srq.id.toLowerCase().includes(t))) matchedOn.push("id")
          if (tokens.some(t => srq.requirement.toLowerCase().includes(t))) matchedOn.push("requirement")
          if (tokens.some(t => linkedPaths.toLowerCase().includes(t))) matchedOn.push("linked-path")
          if (matchedOn.length === 0) matchedOn.push("verification")
        }
        const score =
          (matchedOn.includes("id") ? 12 : 0) +
          (matchedOn.includes("requirement") ? 6 : 0) +
          (pathNeedle ? 8 : 0) +
          (matchedOn.includes("linked-path") ? 3 : 0)
        scored.push({
          score,
          match: {
            project: sys.id,
            kind: "SRQ",
            id: srq.id,
            summary: srq.requirement.length > 140 ? `${srq.requirement.slice(0, 137)}...` : srq.requirement,
            state: srq.alignmentState,
            file: srq.file,
            matchedOn,
            textHash: srq.textHash,
          },
        })
      }
    }

    if (!options.kind) {
      for (const wf of sys.workflows ?? []) {
        const proofPaths = wf.proofs.map((p) => p.path)
        const wfPathHit =
          !pathNeedle ||
          matchesSysPath(wf.file, pathNeedle) ||
          proofPaths.some((p) => matchesSysPath(p, pathNeedle))
        if (pathNeedle && !wfPathHit) continue
        const connText = wf.connections.map((c) => `${c.from} ${c.to} ${c.type}`).join(" ")
        const hay = `${wf.id} ${wf.kind} ${wf.title} ${wf.actorSurfaces} ${wf.trigger} ${wf.successCriterion} ${wf.tracesTo.join(" ")} ${wf.moments.join(" ")} ${connText} ${wf.mapView ?? ""} ${wf.file} ${proofPaths.join(" ")}`
        if (!matchTokens(hay, tokens)) continue
        const matchedOn: string[] = []
        if (pathNeedle) matchedOn.push("path")
        if (tokens.length && tokens.some((t) => wf.id.toLowerCase().includes(t))) matchedOn.push("id")
        if (tokens.length && tokens.some((t) => wf.title.toLowerCase().includes(t))) matchedOn.push("title")
        if (tokens.length && tokens.some((t) => wf.kind.toLowerCase() === t)) matchedOn.push("workflow-kind")
        if (tokens.length && matchedOn.length === 0) matchedOn.push("workflow")
        const score =
          (matchedOn.includes("id") ? 12 : 0) +
          (matchedOn.includes("title") ? 6 : 0) +
          (matchedOn.includes("workflow-kind") ? 4 : 0) +
          (pathNeedle ? 5 : 0)
        scored.push({
          score,
          match: {
            project: sys.id,
            kind: "WF",
            workflowKind: wf.kind,
            id: wf.id,
            summary: `[${wf.kind}] ${wf.title}`,
            state: wf.valid ? "valid" : "invalid",
            file: wf.file,
            matchedOn,
            workflowHash: wf.workflowHash,
          },
        })
      }
    }
  }

  scored.sort((a, b) =>
    Number(b.match.matchedOn.includes("concept")) - Number(a.match.matchedOn.includes("concept")) ||
    b.score - a.score || a.match.project.localeCompare(b.match.project) || a.match.id.localeCompare(b.match.id))
  const matches = scored.slice(0, limit).map((s) => s.match)

  const warning = ontologyWarning(ontology)
  return {
    generatedAt: report.generatedAt,
    ontology: { state: ontology.state, diagnostics: ontology.diagnostics },
    ...(warning && { ontologyWarning: warning }),
    readOnly: true,
    ...(options.project ? { project: options.project } : {}),
    ...(options.query ? { query: options.query } : {}),
    ...(options.path ? { path: options.path } : {}),
    totalMatches: scored.length,
    returned: matches.length,
    matches,
  }
}

export function formatSearchText(result: SearchRequirementsResult): string {
  const lines: string[] = []
  const scope = [
    result.project ? `project=${result.project}` : "all projects",
    result.query ? `query="${result.query}"` : undefined,
    result.path ? `path="${result.path}"` : undefined,
  ]
    .filter(Boolean)
    .join(", ")
  lines.push(`Reqcoon search (${scope}) — ${result.returned}/${result.totalMatches} match(es)`)
  if (result.ontologyWarning) lines.push(result.ontologyWarning)
  if (result.matches.length === 0) {
    lines.push("  (no matching requirements)")
    return lines.join("\n") + "\n"
  }
  for (const m of result.matches) {
    const via = m.matchedOn.length ? ` [${m.matchedOn.join(",")}]` : ""
    const hash = m.textHash ? ` text=${m.textHash}` : m.workflowHash ? ` wf=${m.workflowHash}` : ""
    lines.push(`  [${m.project}] ${m.kind} ${m.id} (${m.state})${via}${hash} — ${m.summary}`)
  }
  return lines.join("\n") + "\n"
}
