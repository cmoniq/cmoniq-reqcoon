/**
 * Automatic change-start and linked-file impact lookup (SRQ-REQ-022).
 *
 * When a change starts (detected from uncommitted Git changes, an optional Git base ref,
 * or active `rattorney` work in flight) or when any linked implementation, test,
 * documentation, normative reference, or specification file changes, resolves every
 * affected requirement, its full chain (`VIS -> PRQ -> EPI -> UC -> SRQ`), and all
 * linked artefacts (`impl`, `tests`, `docs`, `references`, and runnable test metadata).
 */

import { collectSystemEpics, collectSystemUcs } from "./chain.js"
import { emitAffectedEntries, propagateChainReasons } from "./change-start-entries.js"
import {
  addMatchReason,
  collectRattorneySignals,
  detectGitChangedPaths,
  matchesAnyPath,
  matchesTokens,
  normalizeChangePath,
  tokenizeQuery,
  workspaceRelativePath,
  type AffectedRequirementEntry,
  type ChangeStartOptions,
  type ChangeStartResult,
  type LinkedArtefactsBundle,
  type LinkedFilePresence,
  type LinkedWorkflowRef,
} from "./change-start-signals.js"
import { discoverWorkspaceManifests, loadSystemManifest } from "./manifest.js"
import { ontologyWarning } from "./ontology.js"
import { evaluateWorkspace } from "./report.js"
import { filterSystems } from "./search.js"
import type { FileHashEntry, SystemManifest } from "./types.js"
import { createWorkflowMapContext, matchChangedPathsToMapWorkflows } from "./workflow-map.js"
import { resolveDesignDocForWorkflow } from "./workflows.js"

export {
  detectGitChangedPaths,
  formatChangeStartText,
  type AffectedRequirementEntry,
  type ChangeStartOptions,
  type ChangeStartResult,
  type LinkedArtefactsBundle,
  type LinkedFilePresence,
  type LinkedWorkflowRef,
} from "./change-start-signals.js"

/**
 * Resolve every affected requirement, its full chain, and all linked artefacts when a
 * change starts or any linked code, test, documentation, reference, or spec file changes.
 */
export function lookupChangeStart(
  workspaceRoot: string,
  options: ChangeStartOptions = {},
): ChangeStartResult {
  const explicitPaths = [...new Set((options.paths ?? []).map(normalizeChangePath).filter(Boolean))].sort()
  const gitPaths = options.includeGit === false ? [] : detectGitChangedPaths(workspaceRoot, options.baseRef)
  const explicitIds = [...new Set((options.ids ?? []).map((id) => id.trim()).filter(Boolean))]
  const explicitIdSet = new Set(explicitIds.map((id) => id.toUpperCase()))
  const tokens = tokenizeQuery(options.query)

  const manifests = discoverWorkspaceManifests(workspaceRoot).map(loadSystemManifest)
  const manifestsById = new Map<string, SystemManifest>()
  for (const m of manifests) manifestsById.set(m.id, m)

  const report = evaluateWorkspace(
    workspaceRoot,
    undefined,
    options.rattorneyOngoing,
    options.records,
    options.connectionData ? { connectionData: options.connectionData } : undefined,
  )
  const systems = filterSystems(report, options.project, options.allowProjects)
  const visibleProjectIds = new Set(systems.map((s) => s.id))

  const rattorneySignals = collectRattorneySignals(options.rattorneyOngoing, visibleProjectIds)
  const changedPaths = [...new Set([...explicitPaths, ...gitPaths, ...rattorneySignals.paths])].sort()

  const hasMapConnectedWorkflows = systems.some((sys) =>
    (sys.workflows ?? []).some((wf) => wf.connections.length > 0),
  )
  const mapSourceHits =
    changedPaths.length > 0 && hasMapConnectedWorkflows
      ? matchChangedPathsToMapWorkflows(
          workspaceRoot,
          systems,
          changedPaths,
          createWorkflowMapContext(options.connectionData),
        )
      : new Map()

  const affected: AffectedRequirementEntry[] = []
  const allImpl = new Map<string, LinkedFilePresence>()
  const allTests = new Map<string, LinkedFilePresence>()
  const allDocs = new Map<string, LinkedFilePresence>()
  const allRefs = new Map<string, FileHashEntry>()
  const allWorkflows = new Map<string, LinkedWorkflowRef>()

  const mergeBundle = (bundle: LinkedArtefactsBundle): void => {
    for (const f of bundle.impl) allImpl.set(f.path, f)
    for (const f of bundle.tests) allTests.set(f.path, f)
    for (const f of bundle.docs) allDocs.set(f.path, f)
    for (const f of bundle.references) allRefs.set(f.path, f)
    for (const w of bundle.workflows) allWorkflows.set(w.id, w)
  }

  const systemEntries = systems.map((sys) => ({
    sys,
    manifest: manifestsById.get(sys.id),
    ucs: collectSystemUcs(sys),
    epics: collectSystemEpics(sys),
    reasons: {
      srqReasons: new Map<string, Set<string>>(),
      ucReasons: new Map<string, Set<string>>(),
      epiReasons: new Map<string, Set<string>>(),
      prqReasons: new Map<string, Set<string>>(),
      visReasons: new Map<string, Set<string>>(),
    },
  }))
  const entryByProject = new Map(systemEntries.map((entry) => [entry.sys.id, entry]))

  for (const entry of systemEntries) {
    const { sys, manifest, ucs, epics, reasons } = entry
    const { srqReasons, ucReasons, epiReasons, prqReasons, visReasons } = reasons
    const ratIds = rattorneySignals.idsByProject.get(sys.id) ?? new Set<string>()

    const pathHitsFor = (candidate: string): string[] =>
      matchesAnyPath(candidate, workspaceRelativePath(workspaceRoot, sys.rootDir, candidate), changedPaths)

    // 1. Direct path, ID, rattorney, and query hits on SRQs (impl, unit/deploy tests, docs, refs, spec file).
    for (const srq of sys.srqs) {
      const upper = srq.id.toUpperCase()
      if (explicitIdSet.has(upper)) addMatchReason(srqReasons, srq.id, `id:${srq.id}`)
      if (ratIds.has(upper)) addMatchReason(srqReasons, srq.id, `rattorney:${srq.id}`)

      const linkedFiles = [
        ...srq.impl.map((f) => ({ label: "impl", path: f.path })),
        ...srq.tests.map((f) => ({ label: "test", path: f.path })),
        ...srq.docs.map((f) => ({ label: "doc", path: f.path })),
        ...srq.references.map((f) => ({ label: "ref", path: f.path })),
        { label: "spec", path: srq.file },
      ]
      for (const entry of linkedFiles) {
        for (const hit of pathHitsFor(entry.path)) {
          addMatchReason(srqReasons, srq.id, `${entry.label}:${hit}`)
        }
      }

      if (tokens.length > 0) {
        const hay = `${srq.id} ${srq.area} ${srq.requirement} ${srq.verification} ${srq.serves.join(" ")} ${srq.file}`
        if (matchesTokens(hay, tokens)) addMatchReason(srqReasons, srq.id, `query:${options.query}`)
      }
    }

    // 2. Declared configuration elements & element docs -> claimed UCs and their SRQs.
    for (const el of sys.elements ?? []) {
      const hits = pathHitsFor(el.sourceFile)
      if (hits.length === 0) continue
      for (const ucId of el.claimedBy) {
        for (const hit of hits) {
          addMatchReason(ucReasons, ucId, `element-doc:${hit}`)
        }
      }
    }

    // 3. Direct hits on UCs (file, realised, references, ID, rattorney, query).
    for (const uc of ucs) {
      const upper = uc.id.toUpperCase()
      if (explicitIdSet.has(upper)) addMatchReason(ucReasons, uc.id, `id:${uc.id}`)
      if (ratIds.has(upper)) addMatchReason(ucReasons, uc.id, `rattorney:${uc.id}`)
      for (const hit of pathHitsFor(uc.file)) addMatchReason(ucReasons, uc.id, `spec:${hit}`)
      for (const r of uc.realised) {
        for (const hit of pathHitsFor(r)) addMatchReason(ucReasons, uc.id, `realised:${hit}`)
      }
      for (const ref of uc.references) {
        for (const hit of pathHitsFor(ref.path)) addMatchReason(ucReasons, uc.id, `ref:${hit}`)
      }
      if (tokens.length > 0) {
        const hay = `${uc.id} ${uc.title} ${uc.file} ${uc.realised.join(" ")} ${uc.needs}`
        if (matchesTokens(hay, tokens)) addMatchReason(ucReasons, uc.id, `query:${options.query}`)
      }
    }

    // 4. Direct hits on Epics.
    for (const epic of epics) {
      const upper = epic.id.toUpperCase()
      if (explicitIdSet.has(upper)) addMatchReason(epiReasons, epic.id, `id:${epic.id}`)
      for (const hit of pathHitsFor(epic.file)) addMatchReason(epiReasons, epic.id, `spec:${hit}`)
      for (const ref of epic.references) {
        for (const hit of pathHitsFor(ref.path)) addMatchReason(epiReasons, epic.id, `ref:${hit}`)
      }
      if (tokens.length > 0 && matchesTokens(`${epic.id} ${epic.title} ${epic.file}`, tokens)) {
        addMatchReason(epiReasons, epic.id, `query:${options.query}`)
      }
    }

    // 5. Direct hits on PRQs.
    for (const prq of sys.prqs) {
      const upper = prq.id.toUpperCase()
      if (explicitIdSet.has(upper)) addMatchReason(prqReasons, prq.id, `id:${prq.id}`)
      if (ratIds.has(upper)) addMatchReason(prqReasons, prq.id, `rattorney:${prq.id}`)
      for (const hit of pathHitsFor(prq.file)) addMatchReason(prqReasons, prq.id, `spec:${hit}`)
      for (const ref of prq.references) {
        for (const hit of pathHitsFor(ref.path)) addMatchReason(prqReasons, prq.id, `ref:${hit}`)
      }
      if (tokens.length > 0 && matchesTokens(`${prq.id} ${prq.title} ${prq.file}`, tokens)) {
        addMatchReason(prqReasons, prq.id, `query:${options.query}`)
      }
    }

    // 6. Direct hits on Visions.
    for (const vis of sys.visions) {
      const upper = vis.id.toUpperCase()
      if (explicitIdSet.has(upper)) addMatchReason(visReasons, vis.id, `id:${vis.id}`)
      for (const hit of pathHitsFor(vis.file)) addMatchReason(visReasons, vis.id, `spec:${hit}`)
      for (const ref of vis.references) {
        for (const hit of pathHitsFor(ref.path)) addMatchReason(visReasons, vis.id, `ref:${hit}`)
      }
      if (tokens.length > 0 && matchesTokens(`${vis.id} ${vis.title} ${vis.file}`, tokens)) {
        addMatchReason(visReasons, vis.id, `query:${options.query}`)
      }
    }

    // 7. Direct hits on Workflows (WORKFLOWS.md, Proof tests, sibling DESIGN.md for ui, cmoniq-map src, --id WF-*, --query).
    for (const wf of sys.workflows ?? []) {
      const wfReasons: string[] = []
      const upper = wf.id.toUpperCase()
      if (explicitIdSet.has(upper)) wfReasons.push(`workflow-id:${wf.id}`)
      for (const hit of pathHitsFor(wf.file)) wfReasons.push(`workflow:${wf.id}:${hit}`)
      for (const proof of wf.proofs) {
        for (const hit of pathHitsFor(proof.path)) wfReasons.push(`workflow-proof:${wf.id}:${hit}`)
      }
      if (wf.kind === "ui") {
        const designRef = resolveDesignDocForWorkflow(sys.rootDir, wf.file, manifest?.paths.design)
        for (const hit of pathHitsFor(designRef.relPath)) wfReasons.push(`workflow-design:${wf.id}:${hit}`)
      }
      const mapHits = mapSourceHits.get(`${sys.id}:${wf.id}`) ?? []
      for (const mh of mapHits) wfReasons.push(`workflow:${wf.id}:${mh.reason}`)
      if (tokens.length > 0) {
        const connText = wf.connections.map((c) => `${c.from} ${c.to} ${c.type}`).join(" ")
        const hay = `${wf.id} ${wf.kind} ${wf.title} ${wf.actorSurfaces} ${wf.trigger} ${wf.file} ${connText} ${wf.mapView ?? ""}`
        if (matchesTokens(hay, tokens)) wfReasons.push(`workflow-query:${wf.id}:${options.query}`)
      }
      if (wfReasons.length === 0) continue
      const declaredDeps = new Set(sys.dependencies.map((d) => d.target))
      const candidateTargets = [
        entry,
        ...systemEntries.filter((other) => other.sys.id !== sys.id && declaredDeps.has(other.sys.id)),
      ]
      for (const reqId of wf.tracesTo) {
        const targetEntry = candidateTargets.find((candidate) => {
          if (reqId.startsWith("SRQ-")) return candidate.sys.srqs.some((s) => s.id === reqId)
          if (reqId.startsWith("UC-")) return candidate.ucs.some((u) => u.id === reqId)
          if (reqId.startsWith("EPI-")) return candidate.epics.some((e) => e.id === reqId)
          if (reqId.startsWith("PRQ-")) return candidate.sys.prqs.some((p) => p.id === reqId)
          if (reqId.startsWith("VIS-")) return candidate.sys.visions.some((v) => v.id === reqId)
          return false
        }) ?? entryByProject.get(sys.id)!
        const targetReasons = targetEntry.reasons
        for (const reason of wfReasons) {
          if (reqId.startsWith("SRQ-")) addMatchReason(targetReasons.srqReasons, reqId, reason)
          else if (reqId.startsWith("UC-")) addMatchReason(targetReasons.ucReasons, reqId, reason)
          else if (reqId.startsWith("EPI-")) addMatchReason(targetReasons.epiReasons, reqId, reason)
          else if (reqId.startsWith("PRQ-")) addMatchReason(targetReasons.prqReasons, reqId, reason)
          else if (reqId.startsWith("VIS-")) addMatchReason(targetReasons.visReasons, reqId, reason)
        }
      }
    }
  }

  for (const { sys, manifest, epics, ucs, reasons } of systemEntries) {
    propagateChainReasons(sys, epics, ucs, reasons)
    emitAffectedEntries({ report, sys, manifest, epics, ucs, reasons, affected, mergeBundle })
  }

  const warning = ontologyWarning(report.ontology)
  return {
    generatedAt: report.generatedAt,
    readOnly: true,
    ontology: { state: report.ontology.state, diagnostics: report.ontology.diagnostics },
    ...(warning ? { ontologyWarning: warning } : {}),
    ...(options.project ? { project: options.project } : {}),
    sources: {
      explicitPaths,
      gitPaths,
      rattorneyPaths: rattorneySignals.paths,
      rattorneyIds: rattorneySignals.allIds,
      explicitIds,
      ...(options.query ? { query: options.query } : {}),
    },
    changedPaths,
    affected,
    linkedArtefacts: {
      impl: [...allImpl.values()].sort((a, b) => a.path.localeCompare(b.path)),
      tests: [...allTests.values()].sort((a, b) => a.path.localeCompare(b.path)),
      docs: [...allDocs.values()].sort((a, b) => a.path.localeCompare(b.path)),
      references: [...allRefs.values()].sort((a, b) => a.path.localeCompare(b.path)),
      workflows: [...allWorkflows.values()].sort((a, b) => a.id.localeCompare(b.id)),
    },
  }
}
