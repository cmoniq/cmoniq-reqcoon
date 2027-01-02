/**
 * Reqcoon contribution contract requests and loopback HTTP publisher to `rizzstructions`
 * (`SRQ-REQ-081`, `SRQ-REQ-092`, `SRQ-RIZ-009`, `SRQ-RIZ-075`, `SRQ-RIZ-040`).
 *
 * Keeps zero runtime dependency on `rizzstructions` and always fails open on unreachable service.
 */
import { existsSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { xdgStateHome } from "@cmoniq/cmoniq-config"
import { connectTo } from "@cmoniq/cmoniq-logging"
import type { Rizzplay } from "@cmoniq/cmoniq-rizzler"
import type { RequirementOpeningSnapshot } from "./requirement-identification-policy.js"

/** Contribution contract version supported by Reqcoon. */
export const REQCOON_CONTRIBUTION_CONTRACT_VERSION = 1

/** Canonical contribution IDs compiled in `reqcoon/rizzplay/reqcoon.json`. */
export const REQUIREMENT_IDENTIFICATION_CONTRIBUTION_REF = "reqcoon/requirement-identification"
export const CHAIN_PROPAGATION_CONTRIBUTION_REF = "reqcoon/chain-propagation-instruction"
export const WORKFLOW_RIZZDECK_NUDGE_CONTRIBUTION_REF = "reqcoon/workflow-rizzdeck-nudge"

const DEFAULT_TIMEOUT_MS = 1000
const MAX_LEVELS_UP = 6

/** Compiled `(ref, digest)` pair pinning one Reqcoon contribution to its rizzplay content. */
export interface ReqcoonContributionContentRef {
  readonly ref: string
  readonly digest: string
}

/** Compiled content refs loaded from Reqcoon's bundled `rizzplay/reqcoon.json`. */
export interface ReqcoonContributionRefs {
  readonly requirementIdentification?: ReqcoonContributionContentRef
  readonly chainPropagation?: ReqcoonContributionContentRef
  readonly workflowRizzdeckNudge?: ReqcoonContributionContentRef
}

/** Generic `POST /state` contribution publication payload. */
export interface ReqcoonContributionStateRequest {
  readonly program: string
  readonly session: string
  readonly contribute:
    | {
        readonly owner: "reqcoon"
        readonly id: string
        readonly revision: number
        readonly contract: number
        readonly content: ReqcoonContributionContentRef
        readonly facts: Readonly<Record<string, unknown>>
        readonly observedAt: string
      }
    | {
        readonly owner: "reqcoon"
        readonly id: string
        readonly revision: number
        readonly contract: number
        readonly withdraw: true
      }
}

/** Service address metadata published by `rizzstructions` in `service.json`. */
export interface RizzstructionsServiceInfo {
  readonly url: string
  readonly contributionContract?: number
}

/** Contribution status returned by `GET /state?program=...&session=...&contribution=...`. */
export interface RizzstructionsContributionStatus {
  readonly deliveredRevision?: number
}

let cachedRefs: ReqcoonContributionRefs | undefined

function findBundledReqcoonRizzplay(
  start: string = dirname(fileURLToPath(import.meta.url)),
): string | undefined {
  let folder = start
  for (let depth = 0; depth < MAX_LEVELS_UP; depth += 1) {
    const candidate = join(folder, "rizzplay", "reqcoon.json")
    if (existsSync(candidate)) return candidate
    const parent = dirname(folder)
    if (parent === folder) return undefined
    folder = parent
  }
  return undefined
}

/** Load compiled `(ref, digest)` pairs from Reqcoon's bundled `rizzplay/reqcoon.json`. */
export function loadBundledReqcoonContributionRefs(
  rizzplayPath?: string,
): ReqcoonContributionRefs {
  if (!rizzplayPath && cachedRefs) return cachedRefs
  const target = rizzplayPath ?? findBundledReqcoonRizzplay()
  if (!target || !existsSync(target)) return {}
  try {
    const play = JSON.parse(readFileSync(target, "utf8")) as Rizzplay
    const list = play.contributions ?? []
    const findRef = (ref: string): ReqcoonContributionContentRef | undefined => {
      const hit = list.find((item) => item.ref === ref)
      return hit ? { ref: hit.ref, digest: hit.digest } : undefined
    }
    const refs: ReqcoonContributionRefs = {
      ...(findRef(REQUIREMENT_IDENTIFICATION_CONTRIBUTION_REF)
        ? { requirementIdentification: findRef(REQUIREMENT_IDENTIFICATION_CONTRIBUTION_REF) }
        : {}),
      ...(findRef(CHAIN_PROPAGATION_CONTRIBUTION_REF)
        ? { chainPropagation: findRef(CHAIN_PROPAGATION_CONTRIBUTION_REF) }
        : {}),
      ...(findRef(WORKFLOW_RIZZDECK_NUDGE_CONTRIBUTION_REF)
        ? { workflowRizzdeckNudge: findRef(WORKFLOW_RIZZDECK_NUDGE_CONTRIBUTION_REF) }
        : {}),
    }
    if (!rizzplayPath) cachedRefs = refs
    return refs
  } catch {
    return {}
  }
}

/** What one publication of a Reqcoon contribution carries; without facts it withdraws the contribution. */
export interface ReqcoonContributionInput {
  readonly program: string
  readonly session: string
  readonly revision: number
  readonly contentRef: ReqcoonContributionContentRef
  readonly facts?: {
    readonly lines: readonly string[]
    readonly briefText: string
    readonly nudgeText: string
  }
  readonly observedAt?: string
}

function buildContributionRequest(ref: string, input: ReqcoonContributionInput): ReqcoonContributionStateRequest {
  const { program, session, revision, contentRef, facts } = input
  const envelope = {
    owner: "reqcoon",
    id: ref.replace(/^reqcoon\//, ""),
    revision,
    contract: REQCOON_CONTRIBUTION_CONTRACT_VERSION,
  } as const
  if (!facts) return { program, session, contribute: { ...envelope, withdraw: true } }
  return {
    program,
    session,
    contribute: {
      ...envelope,
      content: contentRef,
      facts: { lines: facts.lines, briefText: facts.briefText, nudgeText: facts.nudgeText },
      observedAt: input.observedAt ?? new Date().toISOString(),
    },
  }
}

/** Build a `POST /state` contribute or withdraw payload for `reqcoon/requirement-identification`. */
export function buildRequirementIdentificationContributionRequest(
  input: ReqcoonContributionInput,
): ReqcoonContributionStateRequest {
  return buildContributionRequest(REQUIREMENT_IDENTIFICATION_CONTRIBUTION_REF, input)
}

/** Build a `POST /state` contribute or withdraw payload for `reqcoon/chain-propagation-instruction`. */
export function buildChainPropagationContributionRequest(
  input: ReqcoonContributionInput,
): ReqcoonContributionStateRequest {
  return buildContributionRequest(CHAIN_PROPAGATION_CONTRIBUTION_REF, input)
}

/** Build a `POST /state` contribute or withdraw payload for `reqcoon/workflow-rizzdeck-nudge`. */
export function buildWorkflowRizzdeckNudgeContributionRequest(
  input: ReqcoonContributionInput,
): ReqcoonContributionStateRequest {
  return buildContributionRequest(WORKFLOW_RIZZDECK_NUDGE_CONTRIBUTION_REF, input)
}

/** Read `rizzstructions` service address and negotiated contribution contract version. */
export function readRizzstructionsServiceInfo(
  env: NodeJS.ProcessEnv = process.env,
): RizzstructionsServiceInfo | undefined {
  const overrideUrl = env.RIZZSTRUCTIONS_SERVICE_URL?.trim()
  if (overrideUrl) {
    return { url: overrideUrl.replace(/\/+$/, ""), contributionContract: REQCOON_CONTRIBUTION_CONTRACT_VERSION }
  }
  const stateDir = env.RIZZSTRUCTIONS_STATE_DIR?.trim() || join(xdgStateHome(env), "rizzstructions")
  const addrFile = join(stateDir, "service.json")
  if (!existsSync(addrFile)) return undefined
  try {
    const raw = JSON.parse(readFileSync(addrFile, "utf8")) as Record<string, unknown>
    const url = typeof raw.url === "string" ? raw.url.trim().replace(/\/+$/, "") : ""
    if (!url) return undefined
    const contract =
      typeof raw.contributionContract === "number" && Number.isInteger(raw.contributionContract)
        ? raw.contributionContract
        : undefined
    return { url, ...(contract !== undefined ? { contributionContract: contract } : {}) }
  } catch {
    return undefined
  }
}

/** HTTP client interface used by Reqcoon's session guidance tool. */
export interface ReqcoonContributionPublisher {
  readHeldContract(program: string, session: string): Promise<RequirementOpeningSnapshot | undefined>
  readContributionStatus(
    program: string,
    session: string,
    canonicalId: string,
  ): Promise<RizzstructionsContributionStatus | undefined>
  publishContribution(request: ReqcoonContributionStateRequest): Promise<boolean>
}

async function fetchWithTimeout(
  url: string,
  timeoutMs: number,
  body?: unknown,
): Promise<Response | undefined> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    connectTo("rizzstructions", "http")
    return await fetch(url, {
      ...(body !== undefined
        ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }
        : { method: "GET" }),
      signal: controller.signal,
    })
  } catch {
    return undefined
  } finally {
    clearTimeout(timer)
  }
}

/** Create a fail-open loopback HTTP publisher to `rizzstructions`. */
export function createReqcoonContributionPublisher(options: {
  readonly env?: NodeJS.ProcessEnv
  readonly serviceUrl?: string
  readonly timeoutMs?: number
} = {}): ReqcoonContributionPublisher {
  const env = options.env ?? process.env
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS

  const resolveService = (): RizzstructionsServiceInfo | undefined => {
    if (options.serviceUrl) {
      return {
        url: options.serviceUrl.replace(/\/+$/, ""),
        contributionContract: REQCOON_CONTRIBUTION_CONTRACT_VERSION,
      }
    }
    return readRizzstructionsServiceInfo(env)
  }

  return {
    async readHeldContract(program, session) {
      const svc = resolveService()
      if (!svc) return undefined
      const qs = new URLSearchParams({ program, session, namespace: "contract" })
      const res = await fetchWithTimeout(`${svc.url}/state?${qs.toString()}`, timeoutMs)
      if (!res?.ok) return undefined
      try {
        const body = (await res.json()) as { value?: RequirementOpeningSnapshot }
        return body.value
      } catch {
        return undefined
      }
    },

    async readContributionStatus(program, session, canonicalId) {
      const svc = resolveService()
      if (!svc) return undefined
      if (svc.contributionContract !== undefined && svc.contributionContract < REQCOON_CONTRIBUTION_CONTRACT_VERSION) {
        return undefined
      }
      const qs = new URLSearchParams({ program, session, contribution: canonicalId })
      const res = await fetchWithTimeout(`${svc.url}/state?${qs.toString()}`, timeoutMs)
      if (!res?.ok) return undefined
      try {
        const { contribution } = (await res.json()) as { contribution?: { deliveredRevision?: unknown } }
        return typeof contribution?.deliveredRevision === "number"
          ? { deliveredRevision: contribution.deliveredRevision }
          : undefined
      } catch {
        return undefined
      }
    },

    async publishContribution(request) {
      const svc = resolveService()
      if (!svc) return false
      if (svc.contributionContract !== undefined && svc.contributionContract < REQCOON_CONTRIBUTION_CONTRACT_VERSION) {
        return false
      }
      const res = await fetchWithTimeout(`${svc.url}/state`, timeoutMs, request)
      return res?.ok === true
    },
  }
}
