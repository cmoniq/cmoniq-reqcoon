import test from "node:test"
import { writeConfig } from "./write-config.js"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import { join } from "node:path"
import vm from "node:vm"
import {
  evaluateWorkspace,
  loadRattorneyOngoing,
  loadSystemManifest,
  loadSystemRattorneyData,
  renderCockpitHtml,
  type SystemManifest,
} from "../src/index.js"

/**
 * The bridge between `rattorney` and `reqcoon`.
 *
 * `rattorney` owns the request records; Reqcoon reads them and never writes a byte. The
 * read goes through the service of `rattorney` and its read-only access: the service
 * reduces the records to the work in flight, so no text of a message ever leaves it.
 * Proves TST-REQ-024 — the system requirements whose proof this suite carries.
 */

const SRQ_ROWS = `| ID | Requirement | Verification | Serves | State |
|---|---|---|---|---|
| SRQ-ALP-001 | Core exports a. | Test — test/a.test.ts | UC-ALP-001 | verified |
`

interface Fixture {
  readonly dir: string
  readonly manifest: SystemManifest
}

function setupFixture(): Fixture {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-rattorney-"))
  mkdirSync(join(dir, ".specify/epics"), { recursive: true })
  mkdirSync(join(dir, ".specify/use-cases"), { recursive: true })
  mkdirSync(join(dir, ".specify/system-requirements"), { recursive: true })
  mkdirSync(join(dir, "src"), { recursive: true })
  mkdirSync(join(dir, "test"), { recursive: true })
  mkdirSync(join(dir, "docs"), { recursive: true })

  writeFileSync(join(dir, "src/a.ts"), "export const a = 1\n")
  writeFileSync(join(dir, "test/a.test.ts"), "console.log('ok')\n")
  writeFileSync(join(dir, "docs/req.md"), "# The core\n")
  writeFileSync(join(dir, ".specify/intent.md"), "# PRQ-ALP-001 — Keep the core reliable\n")
  writeFileSync(
    join(dir, ".specify/epics/EPI-ALP-001.md"),
    "# EPI-ALP-001 — Core reliability\n**Purpose:** The core stays verified.\n**Required by:** PRQ-ALP-001\n",
  )
  writeFileSync(
    join(dir, ".specify/use-cases/UC-ALP-001.md"),
    "# UC-ALP-001 — Run the core safely\n**Required by:** PRQ-ALP-001\n**Epic:** EPI-ALP-001\n",
  )
  writeFileSync(join(dir, ".specify/system-requirements/core.md"), SRQ_ROWS)

  writeConfig(join(dir, "alignment.json"), {
    system: {
      id: "alpha",
      name: "Alpha",
      prefix: "ALP",
      tracked_impl: ["src"]
    },
    links: [
      {
        srq: "SRQ-ALP-001",
        impl: ["src/a.ts"],
        tests: ["test/a.test.ts"],
        docs: ["docs/req.md"]
      }
    ]
  })

  return { dir, manifest: loadSystemManifest(join(dir, "alignment.json")) }
}

/** The call the fake service received. */
interface SeenCall {
  readonly method: string
  readonly path: string
  readonly auth: string | undefined
}

/** A service of `rattorney` that answers the ongoing work. */
interface FakeService {
  readonly url: string
  readonly calls: SeenCall[]
  close(): Promise<void>
}

/** Start a service of `rattorney` on a free port of the loopback interface. */
async function startFakeService(body: unknown, status = 200): Promise<FakeService> {
  const calls: SeenCall[] = []
  const server = createServer((req, res) => {
    calls.push({
      method: req.method ?? "",
      path: req.url ?? "",
      auth: req.headers.authorization,
    })
    res.writeHead(status, { "Content-Type": "application/json" })
    res.end(JSON.stringify(body))
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const address = server.address()
  const port = typeof address === "object" && address ? address.port : 0
  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      ),
  }
}

/** The answer of the service: the work that is in flight. */
function ongoingView(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    generatedAt: "2026-11-30T09:00:00.000Z",
    records: [
      {
        id: "msg-1",
        session: "ses_alpha",
        branch: "feature/step-3",
        receivedAt: "2026-11-27T09:00:00.000Z",
        paths: ["src/a.ts"],
        requests: [
          {
            id: "req-1",
            title: "Show the ongoing work in the Cockpit",
            phase: "working",
            requirements: [
              { project: "alpha", prqs: ["PRQ-ALP-001"], ucs: ["UC-ALP-001"], srqs: ["SRQ-ALP-001"] },
            ],
          },
        ],
      },
    ],
    ...overrides,
  }
}

/** The environment that names the service of `rattorney` and the read-only access. */
function connectedEnv(url: string, token = "the-read-only-access"): NodeJS.ProcessEnv {
  return { REQCOON_RATTORNEY_URL: url, REQCOON_RATTORNEY_READ_TOKEN: token }
}

/** An address nobody listens on — the service cannot be reached. */
const UNREACHABLE = "http://127.0.0.1:1"

/**
 * Run the client functions of the Cockpit in a sandbox.
 *
 * The Cockpit renders its panels in the browser, so a test that only greps the server
 * output would never see the zone of `rattorney`. The functions are cut out of the client
 * script and run with the one helper they need.
 */
function runClientFunctions(
  script: string,
  names: readonly string[],
): Record<string, (...args: never[]) => string> {
  const sources = names.map((name) => {
    const start = script.indexOf(`function ${name}(`)
    assert.ok(start >= 0, `the client script must define ${name}`)
    const next = script.indexOf("\nfunction ", start + 1)
    return script.slice(start, next >= 0 ? next : script.length)
  })
  const context = vm.createContext({ esc: (value: unknown) => String(value ?? "") })
  const collected = names.map((name) => `"${name}": ${name}`).join(", ")
  const result = new vm.Script(`${sources.join("\n")}\n;({${collected}})`).runInContext(context)
  return result as Record<string, (...args: never[]) => string>
}

test("a workspace without the service knows nothing about rattorney", async () => {
  const fx = setupFixture()
  try {
    const ongoing = await loadRattorneyOngoing(fx.dir, {})
    assert.equal(ongoing, undefined)
    const data = loadSystemRattorneyData("alpha", undefined)
    assert.equal(data, undefined)
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("the ongoing work comes from the service of rattorney", async () => {
  const fx = setupFixture()
  const service = await startFakeService(ongoingView())
  try {
    const env = connectedEnv(service.url)
    const ongoing = await loadRattorneyOngoing(fx.dir, env)
    assert.ok(ongoing, "the service delivers the ongoing work")
    assert.equal(ongoing.available, true)
    assert.equal(ongoing.asOf, "2026-11-30T09:00:00.000Z")

    const data = loadSystemRattorneyData("alpha", ongoing)
    assert.ok(data, "the system knows the ongoing work")
    assert.equal(data.requests.length, 1)
    const request = data.requests[0]
    assert.ok(request)
    assert.equal(request.title, "Show the ongoing work in the Cockpit")
    assert.equal(request.state, "working")
    assert.equal(request.project, "alpha")
    assert.deepEqual(request.srqs, ["SRQ-ALP-001"])
    assert.deepEqual(request.paths, ["src/a.ts"])
  } finally {
    await service.close()
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("the reader carries the read-only access and only reads", async () => {
  const fx = setupFixture()
  const service = await startFakeService(ongoingView())
  try {
    await loadRattorneyOngoing(fx.dir, connectedEnv(service.url, "the-read-only-access"))
    assert.equal(service.calls.length, 1)
    assert.equal(service.calls[0]?.method, "GET")
    assert.equal(service.calls[0]?.path, "/read/ongoing")
    assert.equal(service.calls[0]?.auth, "Bearer the-read-only-access")
  } finally {
    await service.close()
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("an unreachable service leaves the ongoing work unavailable", async () => {
  const fx = setupFixture()
  try {
    const ongoing = await loadRattorneyOngoing(fx.dir, connectedEnv(UNREACHABLE))
    assert.ok(ongoing, "the workspace is connected, the service is not there")
    assert.equal(ongoing.available, false)
    assert.ok(ongoing.reason, "the reason says why the work is not there")
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("a service that refuses the access leaves the ongoing work unavailable", async () => {
  const fx = setupFixture()
  const service = await startFakeService({ error: "unauthorized" }, 401)
  try {
    const ongoing = await loadRattorneyOngoing(fx.dir, connectedEnv(service.url))
    assert.equal(ongoing?.available, false)
    assert.ok(ongoing?.reason)
  } finally {
    await service.close()
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("a broken answer never takes the report down", async () => {
  const fx = setupFixture()
  const service = await startFakeService("not an object")
  try {
    const ongoing = await loadRattorneyOngoing(fx.dir, connectedEnv(service.url))
    assert.equal(ongoing?.available, false)
    const report = evaluateWorkspace(fx.dir, undefined, ongoing)
    assert.equal(report.systems[0]?.srqs.length, 1)
  } finally {
    await service.close()
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("a request of another project belongs to another project", async () => {
  const fx = setupFixture()
  const service = await startFakeService(
    ongoingView({
      records: [
        {
          id: "msg-2",
          session: "ses_beta",
          receivedAt: "2026-11-27T09:00:00.000Z",
          paths: [],
          requests: [
            {
              id: "req-2",
              title: "Work on another project",
              phase: "working",
              requirements: [{ project: "beta", prqs: [], ucs: [], srqs: ["SRQ-BET-001"] }],
            },
          ],
        },
      ],
    }),
  )
  try {
    const env = connectedEnv(service.url)
    const ongoing = await loadRattorneyOngoing(fx.dir, env)
    const data = loadSystemRattorneyData("alpha", ongoing)
    assert.equal(data?.requests.length, 0)
  } finally {
    await service.close()
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("the report shows the ongoing work with the time of the data", async () => {
  const fx = setupFixture()
  const service = await startFakeService(ongoingView())
  try {
    const ongoing = await loadRattorneyOngoing(fx.dir, connectedEnv(service.url))
    const report = evaluateWorkspace(fx.dir, undefined, ongoing)
    const rattorney = report.systems[0]?.rattorney
    assert.ok(rattorney, "the report knows the ongoing work")
    assert.equal(rattorney.connected, true)
    assert.equal(rattorney.activeCount, 1)
    assert.equal(rattorney.asOf, "2026-11-30T09:00:00.000Z")
    assert.equal(rattorney.unavailable, undefined)
  } finally {
    await service.close()
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("the report shows the ongoing work as unavailable, and the rest of the report stays", async () => {
  const fx = setupFixture()
  try {
    const ongoing = await loadRattorneyOngoing(fx.dir, connectedEnv(UNREACHABLE))
    const report = evaluateWorkspace(fx.dir, undefined, ongoing)
    const rattorney = report.systems[0]?.rattorney
    assert.ok(rattorney, "the report tells that the work is not there")
    assert.equal(rattorney.connected, false)
    assert.ok(rattorney.unavailable, "the reason says why the work is not there")
    assert.equal(rattorney.activeCount, 0)
    // The rest of Reqcoon works without the service of rattorney.
    assert.equal(report.systems[0]?.srqs.length, 1)
    assert.equal(report.systems[0]?.rollup.total, 1)
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("the Cockpit shows the work in flight", async () => {
  const fx = setupFixture()
  const service = await startFakeService(ongoingView())
  try {
    const ongoing = await loadRattorneyOngoing(fx.dir, connectedEnv(service.url))
    const report = evaluateWorkspace(fx.dir, undefined, ongoing)
    const html = renderCockpitHtml(report)
    const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1] ?? ""
    const panel = runClientFunctions(script, ["renderRattorneyPanel"])["renderRattorneyPanel"]!
    const card = panel(report.systems[0] as never)
    assert.match(card, /Ongoing Work \(rattorney\)/)
    assert.match(card, /Show the ongoing work in the Cockpit/)
    assert.match(card, /1 request in flight/)
  } finally {
    await service.close()
    rmSync(fx.dir, { recursive: true, force: true })
  }
})

test("the Cockpit says that the work is not there", async () => {
  const fx = setupFixture()
  try {
    const ongoing = await loadRattorneyOngoing(fx.dir, connectedEnv(UNREACHABLE))
    const report = evaluateWorkspace(fx.dir, undefined, ongoing)
    const html = renderCockpitHtml(report)
    const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1] ?? ""
    const panel = runClientFunctions(script, ["renderRattorneyPanel"])["renderRattorneyPanel"]!
    const card = panel(report.systems[0] as never)
    assert.match(card, /Ongoing Work \(rattorney\)/)
    assert.match(card, /[Uu]navailable/)
    assert.doesNotMatch(card, /no request is in flight/)
  } finally {
    rmSync(fx.dir, { recursive: true, force: true })
  }
})
