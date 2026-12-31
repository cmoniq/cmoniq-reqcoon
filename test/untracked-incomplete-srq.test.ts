import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { evaluateWorkspace, loadRattorneyOngoing } from "../src/index.js"
import { writeConfig } from "./write-config.js"

/**
 * Proves SRQ-REQ-091: report-only `untracked-incomplete-srq` warnings for `partial`/`open`
 * SRQs cited by neither an active rattorney request nor an unfinished non-`audit-plans`
 * task while rattorney ongoing work is available, and silence when unconnected/unavailable.
 */

const SRQ_TABLE = `| ID | Requirement | Verification | Serves | State |
|---|---|---|---|---|
| SRQ-ALP-001 | Verified core rule. | Test — test/a.test.ts | UC-ALP-001 | verified |
| SRQ-ALP-002 | Partial rule tracked by task. | Test — test/a.test.ts | UC-ALP-001 | partial |
| SRQ-ALP-003 | Open rule tracked by active request. | Test — test/a.test.ts | UC-ALP-001 | open |
| SRQ-ALP-004 | Partial rule with no tracker. | Test — test/a.test.ts | UC-ALP-001 | partial |
| SRQ-ALP-005 | Open rule with no tracker. | Test — test/a.test.ts | UC-ALP-001 | open |
`

function makeFixture(): string {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-untracked-srq-"))
  mkdirSync(join(dir, ".specify/epics"), { recursive: true })
  mkdirSync(join(dir, ".specify/use-cases"), { recursive: true })
  mkdirSync(join(dir, ".specify/system-requirements"), { recursive: true })
  mkdirSync(join(dir, "src"), { recursive: true })
  mkdirSync(join(dir, "test"), { recursive: true })
  mkdirSync(join(dir, "docs"), { recursive: true })
  writeFileSync(join(dir, "src/a.ts"), "export const a = 1\n")
  writeFileSync(join(dir, "test/a.test.ts"), "console.log('ok')\n")
  writeFileSync(join(dir, "docs/req.md"), "# Core\n")
  writeFileSync(join(dir, ".specify/intent.md"), "# PRQ-ALP-001 — Core\n")
  writeFileSync(
    join(dir, ".specify/epics/EPI-ALP-001.md"),
    "# EPI-ALP-001 — Core\n**Purpose:** Core.\n**Required by:** PRQ-ALP-001\n",
  )
  writeFileSync(
    join(dir, ".specify/use-cases/UC-ALP-001.md"),
    "# UC-ALP-001 — Core\n**Required by:** PRQ-ALP-001\n**Epic:** EPI-ALP-001\n",
  )
  writeFileSync(join(dir, ".specify/system-requirements/core.md"), SRQ_TABLE)
  writeConfig(join(dir, "alignment.json"), {
    system: { id: "alpha", name: "Alpha", prefix: "ALP", tracked_impl: ["src"] },
    links: [
      { srq: "SRQ-ALP-001", impl: ["src/a.ts"], tests: ["test/a.test.ts"], docs: ["docs/req.md"] },
      { srq: "SRQ-ALP-002", impl: ["src/a.ts"], tests: ["test/a.test.ts"], docs: ["docs/req.md"] },
      { srq: "SRQ-ALP-003", impl: ["src/a.ts"], tests: ["test/a.test.ts"], docs: ["docs/req.md"] },
      { srq: "SRQ-ALP-004", impl: ["src/a.ts"], tests: ["test/a.test.ts"], docs: ["docs/req.md"] },
      { srq: "SRQ-ALP-005", impl: ["src/a.ts"], tests: ["test/a.test.ts"], docs: ["docs/req.md"] },
    ],
  })
  return dir
}

async function startOngoingServer(body: unknown): Promise<{ url: string; close(): Promise<void> }> {
  const server = createServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" })
    res.end(JSON.stringify(body))
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const address = server.address()
  const port = typeof address === "object" && address ? address.port : 0
  return {
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  }
}

test("SRQ-REQ-091: warns only on untracked partial/open SRQs when rattorney ongoing work is available (WF-REQ-08)", async () => {
  const dir = makeFixture()
  const server = await startOngoingServer({
    generatedAt: "2026-12-22T20:00:00.000Z",
    records: [
      {
        id: "msg-1",
        session: "ses-1",
        receivedAt: "2026-12-22T19:00:00.000Z",
        paths: [],
        requests: [
          {
            id: "req-1",
            title: "Build SRQ-ALP-003",
            phase: "working",
            requirements: [{ project: "alpha", prqs: [], ucs: [], srqs: ["SRQ-ALP-003"] }],
          },
        ],
      },
    ],
    tasks: [
      {
        id: "task:2026-12-22-finish-002",
        project: "alpha",
        status: "open",
        requirements: [{ project: "alpha", prqs: [], ucs: [], srqs: ["SRQ-ALP-002"] }],
      },
    ],
  })
  try {
    const ongoing = await loadRattorneyOngoing(dir, {
      REQCOON_RATTORNEY_URL: server.url,
      REQCOON_RATTORNEY_READ_TOKEN: "tok",
    })
    assert.equal(ongoing?.available, true)
    const report = evaluateWorkspace(dir, undefined, ongoing)
    const untracked = (report.systems[0]?.findings ?? []).filter(
      (f) => f.kind === "untracked-incomplete-srq",
    )
    assert.deepEqual(
      untracked.map((f) => ({ severity: f.severity, nodeId: f.nodeId })),
      [
        { severity: "warning", nodeId: "SRQ-ALP-004" },
        { severity: "warning", nodeId: "SRQ-ALP-005" },
      ],
    )
  } finally {
    await server.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test("SRQ-REQ-091: emits no untracked-incomplete-srq warnings when rattorney is unconnected or unavailable", async () => {
  const dir = makeFixture()
  try {
    const unconnectedReport = evaluateWorkspace(dir, undefined, undefined)
    const unconnectedFindings = (unconnectedReport.systems[0]?.findings ?? []).filter(
      (f) => f.kind === "untracked-incomplete-srq",
    )
    assert.deepEqual(unconnectedFindings, [])

    const unavailableOngoing = await loadRattorneyOngoing(dir, {
      REQCOON_RATTORNEY_URL: "http://127.0.0.1:1",
      REQCOON_RATTORNEY_READ_TOKEN: "tok",
    })
    assert.equal(unavailableOngoing?.available, false)
    const unavailableReport = evaluateWorkspace(dir, undefined, unavailableOngoing)
    const unavailableFindings = (unavailableReport.systems[0]?.findings ?? []).filter(
      (f) => f.kind === "untracked-incomplete-srq",
    )
    assert.deepEqual(unavailableFindings, [])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
