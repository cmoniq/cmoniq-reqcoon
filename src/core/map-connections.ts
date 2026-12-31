/**
 * Project connections and libraries resolved from `@cmoniq/cmoniq-map` (SRQ-REQ-007, SRQ-REQ-096).
 *
 * Reads the machine's connection data through `@cmoniq/cmoniq-config`, merges the public map
 * with the optional personal extension via `@cmoniq/cmoniq-map`, maps Pro packages (`<tool>-pro`)
 * and multi-instance personal parts (`part.project`) to their projects, and validates short
 * `kind: "mapped"` manifest entries without leaking machine-specific `place` into stored system
 * versions.
 */
import { readConnectionData, type ConnectionData } from "@cmoniq/cmoniq-config"
import {
  CMONIQ_TOOL_IDS,
  PUBLIC_PART_IDS,
  createPublicMap,
  mergeMaps,
  resolveConnectionMap,
  resolveInstalledParts,
  withoutProSuffix,
  type ConnectionMap,
  type ConnectionPlace,
  type MapDocument,
  type MapOverlay,
} from "@cmoniq/cmoniq-map"
import type { AlignmentFinding } from "./findings.js"
import type { SystemDependencyDeclaration } from "./manifest-types.js"

/** Dependency kind in a project manifest that delegates its definition to the shared map. */
export const MAPPED_DEPENDENCY_KIND = "mapped"

const PUBLIC_TOOL_SET: ReadonlySet<string> = new Set<string>(CMONIQ_TOOL_IDS)
const PUBLIC_KNOWN_IDS: ReadonlySet<string> = new Set<string>([...PUBLIC_PART_IDS, ...CMONIQ_TOOL_IDS])

/** One map connection belonging to a project, with its machine-local `place`. */
export interface ProjectMapConnection {
  readonly from: string
  readonly to: string
  readonly type: string
  readonly direction: "outgoing" | "incoming"
  readonly partner: string
  readonly place: ConnectionPlace
  readonly at?: string
  readonly what?: string
  readonly recommended?: true
  readonly srqs?: readonly string[]
}

/** One map library relationship belonging to a project, with its machine-local `place`. */
export interface ProjectMapLibrary {
  readonly id: string
  readonly role: "uses" | "used-by"
  readonly place: ConnectionPlace
  readonly what?: string
  readonly srqs?: readonly string[]
}

/** A `kind: "mapped"` manifest entry that cannot be judged because the personal extension is not loaded. */
export interface NotCheckableMappedDependency {
  readonly target: string
  readonly status: "not-checkable"
  readonly srq?: string
  readonly reason: string
  readonly wayOut: string
}

/** Map-derived connections, libraries, and uncheckable mapped entries for one project. */
export interface ProjectMapConnectionsReport {
  readonly extensionState: string
  readonly extensionReason?: string
  readonly connections: readonly ProjectMapConnection[]
  readonly libraries: readonly ProjectMapLibrary[]
  readonly notCheckable: readonly NotCheckableMappedDependency[]
}

/** Workspace-level resolved map snapshot shared across all projects in one evaluation pass. */
export interface ResolvedWorkspaceConnectionMap {
  readonly extensionState: string
  readonly extensionReason?: string
  readonly connectionMap: ConnectionMap
  readonly installedParts: ReadonlySet<string>
  readonly partToProject: ReadonlyMap<string, string>
  readonly baseTools: ReadonlySet<string>
  readonly publicKnownIds: ReadonlySet<string>
}

/** Options for loading the workspace connection map. */
export interface LoadWorkspaceConnectionMapOptions {
  readonly connectionData?: ConnectionData
  readonly env?: NodeJS.ProcessEnv
  readonly baseMap?: MapDocument
}

/** Load and resolve the public map plus optional personal extension once for a workspace evaluation. */
export function loadWorkspaceConnectionMap(
  options: LoadWorkspaceConnectionMapOptions = {},
): ResolvedWorkspaceConnectionMap {
  const baseMap = options.baseMap ?? createPublicMap()
  const data = options.connectionData ?? readConnectionDataSafely(options.env)
  const extensionOverlay = data.extension.map as MapOverlay | null
  const merged = mergeMaps(baseMap, extensionOverlay)
  const connectionMap = resolveConnectionMap(data, baseMap)
  const installedParts = resolveInstalledParts(data, baseMap)

  const partToProject = new Map<string, string>()
  for (const part of merged.tools.components) {
    partToProject.set(part.id, part.project ?? part.id)
  }

  const baseTools = new Set<string>([
    ...PUBLIC_TOOL_SET,
    ...baseMap.tools.components.filter((p) => p.scope === "cmoniq").map((p) => p.id),
    ...Object.keys(baseMap.tools.libraries ?? {}),
  ])
  const publicKnownIds = new Set<string>([
    ...PUBLIC_KNOWN_IDS,
    ...baseMap.tools.components.map((p) => p.id),
    ...Object.keys(baseMap.tools.libraries ?? {}),
  ])

  return {
    extensionState: data.extension.state,
    ...(data.extension.state === "invalid" ? { extensionReason: data.extension.reason } : {}),
    connectionMap,
    installedParts,
    partToProject,
    baseTools,
    publicKnownIds,
  }
}

function readConnectionDataSafely(env?: NodeJS.ProcessEnv): ConnectionData {
  try {
    return readConnectionData(env ?? process.env)
  } catch {
    return {
      installedTools: [],
      machineAddresses: [],
      env: {},
      extension: { state: "absent", map: null },
      readFile: () => ({ state: "missing" }),
    }
  }
}

function libraryPlace(
  projectNorm: string,
  otherNorm: string,
  workspaceMap: ResolvedWorkspaceConnectionMap,
): ConnectionPlace {
  const projectMissing = workspaceMap.baseTools.has(projectNorm) && !workspaceMap.installedParts.has(projectNorm)
  const otherMissing = workspaceMap.baseTools.has(otherNorm) && !workspaceMap.installedParts.has(otherNorm)
  return projectMissing || otherMissing ? "not-installed" : "here"
}

/**
 * Resolve one project's map connections and libraries, attaching SRQs from short `kind: "mapped"`
 * manifest entries and reporting unconfirmed `mapped` entries as either `not-checkable` or project
 * findings according to SRQ-REQ-096.
 */
export function resolveProjectMapConnections(input: {
  readonly projectId: string
  readonly manifestPath: string
  readonly dependencies: readonly SystemDependencyDeclaration[]
  readonly workspaceMap: ResolvedWorkspaceConnectionMap
}): {
  readonly report: ProjectMapConnectionsReport
  readonly findings: readonly AlignmentFinding[]
} {
  const { projectId, manifestPath, dependencies, workspaceMap } = input
  const projectNorm = withoutProSuffix(projectId, workspaceMap.baseTools)
  const mappedDeps = dependencies.filter((dep) => dep.kind === MAPPED_DEPENDENCY_KIND)

  const srqsByPartner = new Map<string, Set<string>>()
  for (const dep of mappedDeps) {
    if (!dep.srq) continue
    const targetNorm = withoutProSuffix(dep.target, workspaceMap.baseTools)
    const set = srqsByPartner.get(targetNorm) ?? new Set<string>()
    set.add(dep.srq)
    srqsByPartner.set(targetNorm, set)
  }

  const srqsFor = (partnerNorm: string): readonly string[] | undefined => {
    const set = srqsByPartner.get(partnerNorm)
    return set && set.size > 0 ? [...set].sort() : undefined
  }

  const connections: ProjectMapConnection[] = []
  const confirmedPartners = new Set<string>()

  for (const conn of workspaceMap.connectionMap.connections) {
    const fromProj = withoutProSuffix(
      workspaceMap.partToProject.get(conn.from) ?? conn.from,
      workspaceMap.baseTools,
    )
    const toProj = withoutProSuffix(
      workspaceMap.partToProject.get(conn.to) ?? conn.to,
      workspaceMap.baseTools,
    )
    if (fromProj === toProj) continue

    if (fromProj === projectNorm) {
      confirmedPartners.add(toProj)
      const srqs = srqsFor(toProj)
      connections.push({
        from: conn.from,
        to: conn.to,
        type: conn.type,
        direction: "outgoing",
        partner: toProj,
        place: conn.place,
        ...(conn.at !== undefined ? { at: conn.at } : {}),
        ...(conn.what !== undefined ? { what: conn.what } : {}),
        ...(conn.recommended ? { recommended: true as const } : {}),
        ...(srqs ? { srqs } : {}),
      })
    } else if (toProj === projectNorm) {
      confirmedPartners.add(fromProj)
      const srqs = srqsFor(fromProj)
      connections.push({
        from: conn.from,
        to: conn.to,
        type: conn.type,
        direction: "incoming",
        partner: fromProj,
        place: conn.place,
        ...(conn.at !== undefined ? { at: conn.at } : {}),
        ...(conn.what !== undefined ? { what: conn.what } : {}),
        ...(conn.recommended ? { recommended: true as const } : {}),
        ...(srqs ? { srqs } : {}),
      })
    }
  }

  connections.sort(
    (a, b) =>
      a.direction.localeCompare(b.direction) ||
      a.partner.localeCompare(b.partner) ||
      a.type.localeCompare(b.type) ||
      a.from.localeCompare(b.from) ||
      a.to.localeCompare(b.to),
  )

  const libraries: ProjectMapLibrary[] = []
  for (const [libId, info] of Object.entries(workspaceMap.connectionMap.libraries)) {
    const libNorm = withoutProSuffix(libId, workspaceMap.baseTools)
    const normalizedUsers = info.usedBy.map((user) => withoutProSuffix(user, workspaceMap.baseTools))

    if (libNorm !== projectNorm && normalizedUsers.includes(projectNorm)) {
      confirmedPartners.add(libNorm)
      const srqs = srqsFor(libNorm)
      libraries.push({
        id: libId,
        role: "uses",
        place: libraryPlace(projectNorm, libNorm, workspaceMap),
        ...(info.what !== undefined ? { what: info.what } : {}),
        ...(srqs ? { srqs } : {}),
      })
    } else if (libNorm === projectNorm) {
      for (const user of info.usedBy) {
        const userNorm = withoutProSuffix(user, workspaceMap.baseTools)
        if (userNorm === projectNorm) continue
        confirmedPartners.add(userNorm)
        const srqs = srqsFor(userNorm)
        libraries.push({
          id: user,
          role: "used-by",
          place: libraryPlace(projectNorm, userNorm, workspaceMap),
          ...(info.what !== undefined ? { what: info.what } : {}),
          ...(srqs ? { srqs } : {}),
        })
      }
    }
  }

  libraries.sort((a, b) => a.role.localeCompare(b.role) || a.id.localeCompare(b.id))

  const notCheckable: NotCheckableMappedDependency[] = []
  const findings: AlignmentFinding[] = []
  const isPublicProject = workspaceMap.publicKnownIds.has(projectNorm)

  for (const dep of mappedDeps) {
    const targetNorm = withoutProSuffix(dep.target, workspaceMap.baseTools)
    if (confirmedPartners.has(targetNorm)) continue

    const isPublicTarget = workspaceMap.publicKnownIds.has(targetNorm)
    if (workspaceMap.extensionState !== "loaded" && (!isPublicProject || !isPublicTarget)) {
      const missingName = !isPublicProject ? projectId : dep.target
      const stateDetail =
        workspaceMap.extensionState === "invalid"
          ? `personal map extension is invalid (${workspaceMap.extensionReason ?? "unreadable"})`
          : "personal map extension is not loaded"
      notCheckable.push({
        target: dep.target,
        status: "not-checkable",
        ...(dep.srq ? { srq: dep.srq } : {}),
        reason: `${stateDetail} and cmoniq-map does not hold "${missingName}"`,
        wayOut: "provide a valid personal map extension (~/.config/cmoniq/map.json or CMONIQ_MAP_FILE) defining this connection",
      })
    } else {
      findings.push({
        severity: "warning",
        kind: "unconfirmed-mapped-dependency",
        nodeId: dep.srq ?? projectId,
        path: manifestPath,
        message: `${projectId}: mapped dependency on "${dep.target}"${dep.srq ? ` (${dep.srq})` : ""} is not confirmed by any connection or library of the map`,
      })
    }
  }

  return {
    report: {
      extensionState: workspaceMap.extensionState,
      ...(workspaceMap.extensionReason !== undefined ? { extensionReason: workspaceMap.extensionReason } : {}),
      connections,
      libraries,
      notCheckable,
    },
    findings,
  }
}
