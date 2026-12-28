import test from "node:test"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { evaluateWorkspace, renderCockpitHtml } from "../src/index.js"
import { startTestCockpit } from "./cockpit-fixture.js"
import { DEMO_CONFIG, demoConfig } from "./demo-config.js"
import { writeConfig } from "./write-config.js"

test("Topology Cockpit server serves HTML, exposes live JSON report, enforces CSRF, and knows no attest route", async () => {
  const dir = mkdtempSync(join(tmpdir(), "align-ui-"))
  mkdirSync(join(dir, ".specify/epics"), { recursive: true })
  mkdirSync(join(dir, ".specify/use-cases"), { recursive: true })
  mkdirSync(join(dir, ".specify/system-requirements"), { recursive: true })
  mkdirSync(join(dir, "src"), { recursive: true })

  writeFileSync(join(dir, "src/a.ts"), "export const a = 1\n")
  writeFileSync(join(dir, ".specify/intent.md"), "# PRQ-DEM-001 — Demo\n")
  writeFileSync(join(dir, ".specify/epics/EPI-DEM-001.md"), "# EPI-DEM-001 — Demo Epic\n**Required by:** PRQ-DEM-001\n")
  writeFileSync(join(dir, ".specify/use-cases/UC-DEM-001.md"), "# UC-DEM-001 — Demo UC\n**Required by:** PRQ-DEM-001\n**Epic:** EPI-DEM-001\n")
  writeFileSync(
    join(dir, ".specify/system-requirements/demo.md"),
    "| ID | Requirement | Verification | Serves | State |\n|---|---|---|---|---|\n| SRQ-DEM-001 | Demo works. | Test | UC-DEM-001 | verified |\n",
  )
  writeConfig(join(dir, "alignment.json"), demoConfig())

  const server = await startTestCockpit(dir)
  try {
    const html = await (await fetch(`${server.url}/`)).text()
    assert.match(html, /Reqcoon/)
    assert.match(html, /SRQ-DEM-001/)
    assert.doesNotMatch(html, /fonts\.googleapis\.com|fonts\.gstatic\.com/)

    // Self-hosted SIL OFL fonts serve locally over loopback with zero external CDN fetches.
    const fontRes = await fetch(`${server.url}/fonts/lexend.woff2`)
    assert.equal(fontRes.status, 200)
    assert.equal(fontRes.headers.get("content-type"), "font/woff2")
    assert.ok((await fontRes.arrayBuffer()).byteLength > 1024)
    const missingFont = await fetch(`${server.url}/fonts/unknown.woff2`)
    assert.equal(missingFont.status, 404)

    const rep1 = (await (await fetch(`${server.url}/api/report`)).json()) as ReturnType<typeof evaluateWorkspace>
    assert.equal(rep1.systems[0]!.srqs[0]!.alignmentState, "stale")

    // The old route is gone: the attestations live in the service of the records.
    const gone = await fetch(`${server.url}/api/attest`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": server.token },
      body: JSON.stringify({ systemId: "demo", srqIds: ["SRQ-DEM-001"] }),
    })
    assert.equal(gone.status, 404)

    // A review needs the token of the server.
    const noCsrf = await fetch(`${server.url}/api/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ systemId: "demo", srqIds: ["SRQ-DEM-001"], status: "fulfilled" }),
    })
    assert.equal(noCsrf.status, 403)

    // Without a login the Cockpit writes no review: it does not fall back to a file of
    // the workspace.
    const noService = await fetch(`${server.url}/api/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": server.token },
      body: JSON.stringify({ systemId: "demo", srqIds: ["SRQ-DEM-001"], status: "fulfilled" }),
    })
    assert.equal(noService.status, 401)

    // Static HTML export works cleanly too
    const staticHtml = renderCockpitHtml(rep1, { liveMode: false })
    assert.match(staticHtml, /Static snapshot/)
  } finally {
    await server.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

/* The browser may not stop the server: a click in the page must never take the
   cockpit down. The server belongs to the terminal that started it. */
test("the browser cannot stop the server: no Close control and no shutdown route", async () => {
  const dir = mkdtempSync(join(tmpdir(), "align-ui-noshutdown-"))
  try {
    writeConfig(join(dir, "alignment.json"), DEMO_CONFIG)
    const server = await startTestCockpit(dir)
    try {
      const html = await (await fetch(`${server.url}/`)).text()
      assert.ok(!html.includes("closeBtn"), "the Close button must be gone")
      assert.ok(!/>Close</.test(html), "no Close control may be rendered")
      assert.ok(!html.includes("/api/shutdown"), "the browser must not know a shutdown route")

      const stopped = await fetch(`${server.url}/api/shutdown`, {
        method: "POST",
        headers: { "X-CSRF-Token": server.token },
      })
      assert.equal(stopped.status, 404)

      // The server is still there after the attempt.
      const alive = await fetch(`${server.url}/api/report`)
      assert.equal(alive.status, 200)
    } finally {
      await server.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// A stray backtick inside the client script silently kills the whole Cockpit: the page
// loads, every panel stays empty, and a test that only greps for a label still passes.
