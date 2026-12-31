import test from "node:test"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import vm from "node:vm"
import { parseHTML } from "linkedom"
import {
  evaluateWorkspace,
  expectedRecordId,
  formatShowText,
  RECORDS_SCHEMA_VERSION,
  showRequirements,
  type RecordsAuditReportRecord,
  type RecordsSystemVersionRecord,
} from "../src/index.js"
import { useTestCache } from "./cache-env.js"
import { click } from "./dom.js"
import { SAMPLE_ACCESS } from "./records-samples.js"
import { startCockpitWithRecords, type CockpitWithRecords } from "./records-service-fixture.js"
import { writeConfig } from "./write-config.js"

/**
 * End-to-end Cockpit DOM + live HTTP server + records service proofs for:
 * - SRQ-REQ-015: AI-authored unreviewed requirements display both AI mark and exact `ai_reason`,
 *   clear when accepted in a human requirement review, and reappear when text changes.
 * - SRQ-REQ-043: All four review kinds (human requirement, agentic requirement, human alignment,
 *   agentic alignment) remain strictly separate and independent across live UI interactions,
 *   filter bars, disagreement marks, and overview ledger counts.
 */

test.beforeEach(() => {
  useTestCache()
})

interface LiveDomSession {
  readonly window: Window & typeof globalThis
  readonly document: Document
  waitForPendingFetches(): Promise<void>
}

async function mountLiveCockpitDom(
  server: CockpitWithRecords,
  cookie: string,
): Promise<LiveDomSession> {
  const res = await fetch(`${server.url}/`, { headers: { Cookie: cookie } })
  assert.equal(res.status, 200)
  const html = await res.text()
  const start = html.indexOf("<script>")
  const end = html.indexOf("</script>")
  assert.ok(start >= 0 && end > start, "Cockpit HTML must include client script")
  const script = html.slice(start + "<script>".length, end)

  const { window } = parseHTML(html)
  const pending = new Set<Promise<unknown>>()

  const liveFetch = (input: string | URL, init?: RequestInit): Promise<Response> => {
    const raw = typeof input === "string" ? input : input.toString()
    const targetUrl = raw.startsWith("http") ? raw : `${server.url}${raw}`
    const headers = new Headers(init?.headers)
    headers.set("Cookie", cookie)
    const p = fetch(targetUrl, { ...init, headers })
    pending.add(p)
    p.finally(() => pending.delete(p))
    return p
  }

  const sandbox: Record<string, unknown> = {
    window,
    document: window.document,
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    fetch: liveFetch,
    requestAnimationFrame: (fn: () => void) => setTimeout(fn, 0),
    cancelAnimationFrame: (id: NodeJS.Timeout) => clearTimeout(id),
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    localStorage: {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    },
    navigator: window.navigator,
    location: window.location,
    URL,
    CSS: window.CSS ?? { escape: (value: string) => value },
  }
  sandbox.globalThis = sandbox
  vm.createContext(sandbox)
  vm.runInContext(script, sandbox, { timeout: 20000 })

  const waitForPendingFetches = async (): Promise<void> => {
    for (let i = 0; i < 15; i++) {
      if (pending.size > 0) {
        await Promise.allSettled([...pending])
      }
      await new Promise((r) => setTimeout(r, 25))
      if (pending.size === 0) break
    }
  }

  await waitForPendingFetches()
  return { window, document: window.document, waitForPendingFetches }
}

function makeAiAndReviewWorkspace(): string {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-review-e2e-"))
  mkdirSync(join(dir, ".specify", "use-cases"), { recursive: true })
  mkdirSync(join(dir, ".specify", "system-requirements"), { recursive: true })
  mkdirSync(join(dir, "src"), { recursive: true })
  mkdirSync(join(dir, "test"), { recursive: true })

  writeFileSync(join(dir, "src", "webhook.ts"), "export const webhook = true\n")
  writeFileSync(join(dir, "src", "queue.ts"), "export const queue = true\n")
  writeFileSync(join(dir, "test", "webhook.test.ts"), "export const ok = true\n")

  writeFileSync(
    join(dir, ".specify", "intent.md"),
    "---\ndraft_state: ai-generated\nai_reason: Bootstrapped from initial product interview\n---\n# PRQ-DEM-001 — Keep webhooks dependable\n",
  )
  writeFileSync(
    join(dir, ".specify", "use-cases", "UC-DEM-001.md"),
    "---\ndraft_state: ai-generated\nai_reason: Inferred from webhook CLI workflow\n---\n# UC-DEM-001 — Deliver webhook payloads\n**Required by:** PRQ-DEM-001\n",
  )
  writeFileSync(
    join(dir, ".specify", "system-requirements", "demo.md"),
    "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n" +
      "| SRQ-DEM-001 | The webhook handler shall retry failed deliveries. | Test — test/webhook.test.ts | UC-DEM-001 | ai-generated: Drafted from newly added webhook handler |\n" +
      "| SRQ-DEM-002 | The queue shall preserve message ordering. | Test — test/webhook.test.ts | UC-DEM-001 | implemented |\n",
  )

  writeConfig(join(dir, "alignment.json"), {
    system: {
      id: "demo",
      name: "Demo",
      prefix: "DEM",
      tracked_impl: ["src"],
    },
    links: [
      { srq: "SRQ-DEM-001", impl: ["src/webhook.ts"], tests: ["test/webhook.test.ts"] },
      { srq: "SRQ-DEM-002", impl: ["src/queue.ts"], tests: ["test/webhook.test.ts"] },
    ],
  })
  return dir
}

test("SRQ-REQ-015: AI-authored unreviewed requirements display both AI mark and exact ai_reason in Cockpit DOM and show, clear upon human acceptance, and reappear when text changes (WF-REQ-02)", async () => {
  const dir = makeAiAndReviewWorkspace()
  const server = await startCockpitWithRecords(dir)
  try {
    const cookie = await server.login()
    const dom = await mountLiveCockpitDom(server, cookie)

    // 1. Open SRQ-DEM-001 detail window: must display AI mark AND exact ai_reason.
    const srqOpen = dom.document.querySelector('#chainSvg .node-open[data-kind="SRQ"][data-id="SRQ-DEM-001"]')
    assert.ok(srqOpen, "SRQ-DEM-001 Details button must exist")
    click(dom.window, srqOpen)

    const srqWin = dom.document.querySelector('.float-win[data-win-key="SRQ:demo:SRQ-DEM-001"]')
    assert.ok(srqWin, "SRQ-DEM-001 detail window must open")
    assert.ok(srqWin.querySelector(".provenance-mark"), "SRQ-DEM-001 must render AI provenance mark")
    const srqAiBox = srqWin.querySelector(".explain-box.aigen")
    assert.ok(srqAiBox, "SRQ-DEM-001 must render AI explanation box")
    assert.match(srqAiBox.textContent ?? "", /Drafted from newly added webhook handler/)

    // Also verify CLI `show` prints AI provenance + reason before human acceptance.
    const showBefore = showRequirements(dir, { ids: ["SRQ-DEM-001", "PRQ-DEM-001", "UC-DEM-001"] })
    const showBeforeText = formatShowText(showBefore)
    assert.match(showBeforeText, /AI draft: awaiting human requirement review — Drafted from newly added webhook handler/)
    assert.match(showBeforeText, /AI draft: awaiting human requirement review — Bootstrapped from initial product interview/)
    assert.match(showBeforeText, /AI draft: awaiting human requirement review — Inferred from webhook CLI workflow/)

    // 2. Open PRQ-DEM-001 and UC-DEM-001 detail windows: must also display AI mark AND exact ai_reason.
    const prqOpen = dom.document.querySelector('#chainSvg .node-open[data-kind="PRQ"][data-id="PRQ-DEM-001"]')
    assert.ok(prqOpen, "PRQ-DEM-001 Details button must exist")
    click(dom.window, prqOpen)
    const prqWin = dom.document.querySelector('.float-win[data-win-key="PRQ:demo:PRQ-DEM-001"]')
    assert.ok(prqWin, "PRQ-DEM-001 detail window must open")
    assert.ok(prqWin.querySelector(".provenance-mark"), "PRQ-DEM-001 must render AI provenance mark")
    assert.match(prqWin.querySelector(".explain-box.aigen")?.textContent ?? "", /Bootstrapped from initial product interview/)

    const ucOpen = dom.document.querySelector('#chainSvg .node-open[data-kind="UC"][data-id="UC-DEM-001"]')
    assert.ok(ucOpen, "UC-DEM-001 Details button must exist")
    click(dom.window, ucOpen)
    const ucWin = dom.document.querySelector('.float-win[data-win-key="UC:demo:UC-DEM-001"]')
    assert.ok(ucWin, "UC-DEM-001 detail window must open")
    assert.ok(ucWin.querySelector(".provenance-mark"), "UC-DEM-001 must render AI provenance mark")
    assert.match(ucWin.querySelector(".explain-box.aigen")?.textContent ?? "", /Inferred from webhook CLI workflow/)

    // 3. Accept SRQ-DEM-001 via real human requirement review button in Cockpit DOM.
    const acceptSrqBtn = srqWin.querySelector('[data-requirement-review-action="accepted"][data-target="SRQ-DEM-001"]')
    assert.ok(acceptSrqBtn, "Accept button must exist in SRQ-DEM-001 detail window")
    click(dom.window, acceptSrqBtn)
    await dom.waitForPendingFetches()

    // After human acceptance: SRQ-DEM-001 AI-drafted mark & box clear, while PRQ-DEM-001 still shows its own!
    const srqWinAfter = dom.document.querySelector('.float-win[data-win-key="SRQ:demo:SRQ-DEM-001"]')!
    assert.equal(srqWinAfter.querySelector(".provenance-mark"), null, "AI provenance mark must clear once accepted by human requirement review")
    assert.equal(srqWinAfter.querySelector(".explain-box.aigen"), null, "AI draft box must clear once accepted by human requirement review")

    const prqWinStillUnreviewed = dom.document.querySelector('.float-win[data-win-key="PRQ:demo:PRQ-DEM-001"]')!
    assert.ok(prqWinStillUnreviewed.querySelector(".provenance-mark"), "Unaccepted PRQ-DEM-001 must keep its AI mark")
    assert.match(prqWinStillUnreviewed.querySelector(".explain-box.aigen")?.textContent ?? "", /Bootstrapped from initial product interview/)

    // Accept PRQ-DEM-001 as well and confirm its AI mark clears too.
    const acceptPrqBtn = prqWinStillUnreviewed.querySelector('[data-requirement-review-action="accepted"][data-target="PRQ-DEM-001"]')!
    click(dom.window, acceptPrqBtn)
    await dom.waitForPendingFetches()
    const prqWinAfter = dom.document.querySelector('.float-win[data-win-key="PRQ:demo:PRQ-DEM-001"]')!
    assert.equal(prqWinAfter.querySelector(".provenance-mark"), null, "PRQ-DEM-001 AI mark must clear once accepted")
    assert.equal(prqWinAfter.querySelector(".explain-box.aigen"), null, "PRQ-DEM-001 AI draft box must clear once accepted")

    // 4. Edit SRQ-DEM-001 text so human acceptance becomes stale: AI mark and ai_reason MUST reappear!
    writeFileSync(
      join(dir, ".specify", "system-requirements", "demo.md"),
      "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n" +
        "| SRQ-DEM-001 | The webhook handler shall retry failed deliveries with backoff. | Test — test/webhook.test.ts | UC-DEM-001 | ai-generated: Drafted from newly added webhook handler |\n" +
        "| SRQ-DEM-002 | The queue shall preserve message ordering. | Test — test/webhook.test.ts | UC-DEM-001 | implemented |\n",
    )
    const domAfterEdit = await mountLiveCockpitDom(server, cookie)
    const srqOpenAfterEdit = domAfterEdit.document.querySelector('#chainSvg .node-open[data-kind="SRQ"][data-id="SRQ-DEM-001"]')!
    click(domAfterEdit.window, srqOpenAfterEdit)
    const srqWinReappeared = domAfterEdit.document.querySelector('.float-win[data-win-key="SRQ:demo:SRQ-DEM-001"]')!
    assert.ok(srqWinReappeared.querySelector(".provenance-mark"), "AI mark must reappear when requirement text changes after acceptance")
    assert.match(
      srqWinReappeared.querySelector(".explain-box.aigen")?.textContent ?? "",
      /Drafted from newly added webhook handler/,
    )
  } finally {
    await server.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test("SRQ-REQ-043: all four review kinds stay strictly separate and independent end-to-end across live Cockpit DOM, HTTP writes, filters, disagreement marks, and overview ledgers", async () => {
  const dir = makeAiAndReviewWorkspace()
  const server = await startCockpitWithRecords(dir)
  try {
    const baseReport = evaluateWorkspace(dir)
    const srq1 = baseReport.systems[0]!.srqs.find((s) => s.id === "SRQ-DEM-001")!

    // Seed system version + initial agentic audit (agentic alignment=aligned, agentic requirement=flawed).
    const vBase = {
      schemaVersion: RECORDS_SCHEMA_VERSION,
      kind: "system-version" as const,
      system: "demo",
      name: "1.0.0",
      commits: [{ repository: "demo", commit: "d".repeat(40) }],
      snapshot: {
        nodes: [
          { id: srq1.id, kind: "requirement", hash: srq1.srqHash, text: srq1.requirement },
        ],
      },
    }
    const version: RecordsSystemVersionRecord = { ...vBase, id: expectedRecordId(vBase) }
    await server.service.putRecord(SAMPLE_ACCESS.recorder, version)

    const audit1Base = {
      schemaVersion: RECORDS_SCHEMA_VERSION,
      kind: "audit-report" as const,
      systemVersionId: version.id,
      startNode: srq1.id,
      nodes: [
        { id: srq1.id, kind: "requirement", hash: srq1.srqHash },
        { id: srq1.impl[0]!.path, kind: "implementation", hash: srq1.impl[0]!.sha256! },
        { id: srq1.tests[0]!.path, kind: "test", hash: srq1.tests[0]!.sha256! },
      ],
      result: "aligned" as const,
      confidence: 91,
      evidence: "Code matches the retry requirement.",
      differences: [],
      requirementReview: {
        verdict: "flawed" as const,
        findings: ["Missing max retry count."],
        confidence: 88,
        evidence: "Missing max retry count.",
      },
      auditor: "reqoncile-test",
      auditedAt: "2026-12-01T10:00:00.000Z",
    }
    const audit1: RecordsAuditReportRecord = { ...audit1Base, id: expectedRecordId(audit1Base) }
    await server.service.putRecord(SAMPLE_ACCESS.reqoncile, audit1)

    const cookie = await server.login()
    const dom = await mountLiveCockpitDom(server, cookie)

    // Open detail windows for both SRQ-DEM-001 and SRQ-DEM-002.
    click(dom.window, dom.document.querySelector('#chainSvg .node-open[data-kind="SRQ"][data-id="SRQ-DEM-001"]')!)
    click(dom.window, dom.document.querySelector('#chainSvg .node-open[data-kind="SRQ"][data-id="SRQ-DEM-002"]')!)

    const srq1Sections = () => {
      const win = dom.document.querySelector('.float-win[data-win-key="SRQ:demo:SRQ-DEM-001"]')!
      return {
        win,
        req: win.querySelector('.review-section[data-review-kind="requirement"]')!,
        align: win.querySelector('.review-section[data-review-kind="alignment"]')!,
      }
    }

    // Initial state: agentic requirement=Flawed, human requirement=Unreviewed, agentic alignment=Aligned, human alignment=Unreviewed.
    let s1 = srq1Sections()
    assert.match(s1.req.textContent ?? "", /Flawed/)
    assert.match(s1.req.textContent ?? "", /Missing max retry count\./)
    assert.match(s1.req.textContent ?? "", /Unreviewed/)
    assert.match(s1.align.textContent ?? "", /Aligned/)
    assert.match(s1.align.textContent ?? "", /Code matches the retry requirement\./)
    assert.match(s1.align.textContent ?? "", /Unreviewed/)

    // Step 1: Human accepts requirement wording (human requirement review ONLY).
    click(dom.window, s1.req.querySelector('[data-requirement-review-action="accepted"]')!)
    await dom.waitForPendingFetches()

    s1 = srq1Sections()
    assert.match(s1.req.textContent ?? "", /Accepted/)
    assert.match(s1.req.textContent ?? "", /Flawed/) // Agentic requirement review untouched!
    assert.match(s1.align.textContent ?? "", /Unreviewed/) // Human alignment review untouched!
    assert.match(s1.align.textContent ?? "", /Aligned/) // Agentic alignment review untouched!
    // Disagreement mark ≠ appears on the card because human=accepted disagrees with agent=flawed!
    const card1AfterAccept = dom.document.querySelector('#chainSvg .node-card[data-kind="SRQ"][data-id="SRQ-DEM-001"]')!
    assert.match(card1AfterAccept.textContent ?? "", /≠/)

    // Step 2: Human marks alignment violated with note (human alignment review ONLY).
    const alignNote = s1.align.querySelector(".review-note") as HTMLInputElement
    alignNote.value = "Missing timeout guard in handler"
    click(dom.window, s1.align.querySelector('[data-review-action="violated"]')!)
    await dom.waitForPendingFetches()

    s1 = srq1Sections()
    assert.match(s1.req.textContent ?? "", /Accepted/) // Human requirement review untouched!
    assert.match(s1.req.textContent ?? "", /Flawed/) // Agentic requirement review untouched!
    assert.match(s1.align.textContent ?? "", /Violated/)
    assert.match(s1.align.textContent ?? "", /Missing timeout guard in handler/)
    assert.match(s1.align.textContent ?? "", /Aligned/) // Agentic alignment review untouched!

    // Step 3: Disputing without a reason is refused client-side; disputing WITH a reason updates ONLY human requirement review.
    const reqReason = s1.req.querySelector(".review-reason") as HTMLInputElement
    reqReason.value = ""
    click(dom.window, s1.req.querySelector('[data-requirement-review-action="disputed"]')!)
    await dom.waitForPendingFetches()
    assert.match(srq1Sections().req.textContent ?? "", /Accepted/, "empty-reason dispute must not overwrite Accepted")

    reqReason.value = "Needs explicit retry cap"
    click(dom.window, srq1Sections().req.querySelector('[data-requirement-review-action="disputed"]')!)
    await dom.waitForPendingFetches()

    s1 = srq1Sections()
    assert.match(s1.req.textContent ?? "", /Disputed/)
    assert.match(s1.req.textContent ?? "", /Needs explicit retry cap/)
    assert.match(s1.req.textContent ?? "", /Flawed/) // Agentic requirement untouched!
    assert.match(s1.align.textContent ?? "", /Violated/) // Human alignment untouched!
    assert.match(s1.align.textContent ?? "", /Missing timeout guard in handler/)
    assert.match(s1.align.textContent ?? "", /Aligned/) // Agentic alignment untouched!

    // Step 4: Store a newer agentic audit flipping BOTH agentic verdicts (alignment=drifted, requirement=sound),
    // and mark SRQ-DEM-002 alignment fulfilled via DOM click (which refreshes the live report).
    const audit2Base = {
      ...audit1Base,
      result: "drifted" as const,
      confidence: 86,
      evidence: "Retry loop never exits on 4xx.",
      differences: [{ evidence: "Retry loop ignores 4xx status.", nodes: [srq1.id] }],
      requirementReview: {
        verdict: "sound" as const,
        findings: [],
        confidence: 94,
        evidence: "Wording is clear and verifiable.",
      },
      auditedAt: "2026-12-01T11:00:00.000Z",
    }
    const audit2: RecordsAuditReportRecord = { ...audit2Base, id: expectedRecordId(audit2Base) }
    await server.service.putRecord(SAMPLE_ACCESS.reqoncile, audit2)

    const srq2Win = dom.document.querySelector('.float-win[data-win-key="SRQ:demo:SRQ-DEM-002"]')!
    click(dom.window, srq2Win.querySelector('[data-review-action="fulfilled"]')!)
    await dom.waitForPendingFetches()

    // Now verify all 4 review kinds independently on SRQ-DEM-001 & SRQ-DEM-002!
    s1 = srq1Sections()
    assert.match(s1.req.textContent ?? "", /Disputed/)
    assert.match(s1.req.textContent ?? "", /Needs explicit retry cap/)
    assert.match(s1.req.textContent ?? "", /Sound/)
    assert.match(s1.req.textContent ?? "", /Wording is clear and verifiable\./)
    assert.match(s1.align.textContent ?? "", /Violated/)
    assert.match(s1.align.textContent ?? "", /Missing timeout guard in handler/)
    assert.match(s1.align.textContent ?? "", /Drifted/)
    assert.match(s1.align.textContent ?? "", /Retry loop never exits on 4xx\./)

    const srq2WinAfter = dom.document.querySelector('.float-win[data-win-key="SRQ:demo:SRQ-DEM-002"]')!
    assert.match(srq2WinAfter.querySelector('.review-section[data-review-kind="requirement"]')!.textContent ?? "", /Unreviewed/)
    assert.match(srq2WinAfter.querySelector('.review-section[data-review-kind="alignment"]')!.textContent ?? "", /Fulfilled/)

    // Step 5: Independent filter bars filter strictly by their own review kind.
    const visibleSrqs = () =>
      Array.from(dom.document.querySelectorAll('#chainSvg .node-card[data-kind="SRQ"]')).map(
        (el) => el.getAttribute("data-id") ?? "",
      )
    const reqBar = dom.document.querySelector("#requirementReviewFilterBar")!
    const alignBar = dom.document.querySelector("#alignmentReviewFilterBar")!

    click(dom.window, reqBar.querySelector('[data-rflt="disputed"]')!)
    assert.deepEqual(visibleSrqs(), ["SRQ-DEM-001"])
    click(dom.window, reqBar.querySelector('[data-rflt="unreviewed"]')!)
    assert.deepEqual(visibleSrqs(), ["SRQ-DEM-002"])
    click(dom.window, reqBar.querySelector('[data-rflt="all"]')!)

    click(dom.window, alignBar.querySelector('[data-rflt="violated"]')!)
    assert.deepEqual(visibleSrqs(), ["SRQ-DEM-001"])
    click(dom.window, alignBar.querySelector('[data-rflt="fulfilled"]')!)
    assert.deepEqual(visibleSrqs(), ["SRQ-DEM-002"])
    click(dom.window, alignBar.querySelector('[data-rflt="all"]')!)

    // Step 6: Live report API confirms exact independent ledger counts across all 4 review kinds.
    const reportRes = await fetch(`${server.url}/api/report`, { headers: { Cookie: cookie } })
    const liveReport = (await reportRes.json()) as ReturnType<typeof evaluateWorkspace>
    const rollup = liveReport.systems[0]!.rollup
    assert.equal(rollup.humanRequirementDisputed, 1)
    assert.equal(rollup.humanRequirementUnreviewed, 1)
    assert.equal(rollup.agenticRequirementSound, 1)
    assert.equal(rollup.agenticRequirementUnaudited, 1)
    assert.equal(rollup.humanAlignmentViolated, 1)
    assert.equal(rollup.humanAlignmentFulfilled, 1)
    assert.equal(rollup.agenticAlignmentDrifted, 1)
    assert.equal(rollup.agenticAlignmentUnaudited, 1)
  } finally {
    await server.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
