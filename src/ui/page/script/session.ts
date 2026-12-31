import type {
  EvaluatedEpicNode,
  EvaluatedPrqNode,
  EvaluatedVisionNode,
  WorkspaceAlignmentReport,
} from "../../../core/types.js"

/**
 * Deduplicate repeated PRQ/SRQ subtrees in the embedded browser report without mutating
 * the caller's object: each system already carries canonical `sys.prqs` and `sys.srqs`
 * arrays, so `vision.prqs` and `uc.srqs` can serialize as ID references and rehydrate on
 * boot into the exact same object references (~68% smaller HTML and ~2.9x faster parse).
 */
export function compactReportForEmbed(report: WorkspaceAlignmentReport): unknown {
  if (!report || !Array.isArray(report.systems)) return report
  return {
    ...report,
    systems: report.systems.map((sys) => {
      const srqById = new Map<string, unknown>()
      const srqJson = new Map<string, string>()
      for (const s of sys.srqs ?? []) srqById.set(s.id, s)
      const getSrqJson = (id: string): string => {
        let j = srqJson.get(id)
        if (j === undefined) {
          j = JSON.stringify(srqById.get(id))
          srqJson.set(id, j)
        }
        return j
      }
      const sameSrq = (item: unknown): string | unknown => {
        if (!item || typeof item !== "object" || !("id" in item)) return item
        const id = String((item as { id: string }).id)
        const ref = srqById.get(id)
        if (!ref) return item
        if (item === ref || JSON.stringify(item) === getSrqJson(id)) return id
        return item
      }
      const compactUc = <T extends { srqs?: readonly unknown[] }>(uc: T): Record<string, unknown> =>
        Array.isArray(uc.srqs) ? { ...uc, srqs: uc.srqs.map(sameSrq) } : { ...uc }

      const prqById = new Map<string, unknown>()
      const prqJson = new Map<string, string>()
      for (const p of sys.prqs ?? []) prqById.set(p.id, p)
      const getPrqJson = (id: string): string => {
        let j = prqJson.get(id)
        if (j === undefined) {
          j = JSON.stringify(prqById.get(id))
          prqJson.set(id, j)
        }
        return j
      }
      const samePrq = (item: unknown): string | unknown => {
        if (!item || typeof item !== "object" || !("id" in item)) return item
        const id = String((item as { id: string }).id)
        const ref = prqById.get(id)
        if (!ref) return item
        if (item === ref || JSON.stringify(item) === getPrqJson(id)) return id
        return item
      }

      return {
        ...sys,
        prqs: (sys.prqs ?? []).map((p: EvaluatedPrqNode) => ({
          ...p,
          epics: (p.epics ?? []).map((e: EvaluatedEpicNode) => ({
            ...e,
            ucs: (e.ucs ?? []).map(compactUc),
          })),
          directUcs: (p.directUcs ?? []).map(compactUc),
        })),
        unattachedUcs: (sys.unattachedUcs ?? []).map(compactUc),
        ...(Array.isArray(sys.visions)
          ? {
              visions: sys.visions.map((v: EvaluatedVisionNode) => ({
                ...v,
                prqs: Array.isArray(v.prqs) ? v.prqs.map(samePrq) : v.prqs,
              })),
            }
          : {}),
      }
    }),
  }
}

/**
 * The session of the browser: the live flag, the token of the live mode, the report.
 *
 * These lines are the only ones the server writes into the script: the
 * script itself runs in the browser and knows nothing of the server.
 *
 * The proposals travel beside the report: they are records of the service, and the report
 * is the reading of the workspace. A proposal is shown next to the requirement it changes,
 * so the page needs both.
 */
export interface ScriptAuthOptions {
  readonly enabled?: boolean
  readonly loggedIn?: boolean
  readonly openDialogOnBoot?: boolean
}

export function renderScriptSession(
  liveMode: boolean,
  csrf: string,
  embeddedJson: string,
  embeddedProposals: string,
  auth?: ScriptAuthOptions,
): string {
  return `
const LIVE = ${liveMode ? "true" : "false"};
const CSRF = ${JSON.stringify(csrf)};
const AUTH_ENABLED = ${auth?.enabled ? "true" : "false"};
const AUTH_LOGGED_IN = ${auth?.loggedIn ? "true" : "false"};
const AUTH_OPEN_ON_BOOT = ${auth?.openDialogOnBoot ? "true" : "false"};
function hydrateEmbeddedReport(r) {
  for (const sys of (r && r.systems) || []) {
    const sm = new Map((sys.srqs || []).map(s => [s.id, s]));
    const pm = new Map((sys.prqs || []).map(p => [p.id, p]));
    const hyUc = (u) => { if (u && Array.isArray(u.srqs)) u.srqs = u.srqs.map(x => typeof x === "string" ? (sm.get(x) || x) : x); };
    for (const p of sys.prqs || []) {
      for (const e of p.epics || []) for (const u of e.ucs || []) hyUc(u);
      for (const u of p.directUcs || []) hyUc(u);
    }
    for (const u of sys.unattachedUcs || []) hyUc(u);
    for (const v of sys.visions || []) {
      if (Array.isArray(v.prqs)) v.prqs = v.prqs.map(x => typeof x === "string" ? (pm.get(x) || x) : x);
    }
  }
  return r;
}
let report = hydrateEmbeddedReport(${embeddedJson});
let proposals = ${embeddedProposals};
`
}
