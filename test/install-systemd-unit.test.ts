import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { afterEach, describe, it } from "node:test"
import { fileURLToPath } from "node:url"

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..")
const scriptPath = join(packageRoot, "scripts", "install_systemd_unit.sh")

const tempDirs: string[] = []
function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-unit-test-"))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true })
})

describe("reqcoon scripts/install_systemd_unit.sh (WF-REQ-13)", () => {
  it("prints a Restart=always loopback unit on port 4173 with --no-open and optional REQCOON_RECORDS_URL", () => {
    const dir = makeTempDir()
    const workspace = join(dir, "workspace")
    const fakeEntry = join(dir, "cli.js")
    mkdirSync(workspace, { recursive: true })
    writeFileSync(fakeEntry, "// entry\n")

    const baseEnv = { ...process.env }
    delete baseEnv.REQCOON_RECORDS_URL

    const withoutRecords = spawnSync(
      "bash",
      [scriptPath, "--print-unit", "--root", workspace, "--entry", fakeEntry, "--node", "/usr/bin/node"],
      { encoding: "utf8", env: baseEnv },
    )
    assert.equal(withoutRecords.status, 0, withoutRecords.stderr)
    assert.match(withoutRecords.stdout, /Description=reqcoon-ui - Alignment Topology Cockpit web UI/)
    assert.match(withoutRecords.stdout, new RegExp(`WorkingDirectory=${workspace}`))
    assert.match(
      withoutRecords.stdout,
      new RegExp(`ExecStart=/usr/bin/node ${fakeEntry} ui --root ${workspace} --host 127\\.0\\.0\\.1 --port 4173 --no-open`),
    )
    assert.match(withoutRecords.stdout, /Restart=always/)
    assert.doesNotMatch(withoutRecords.stdout, /REQCOON_RECORDS_URL/)
    assert.doesNotMatch(withoutRecords.stdout, /\/usr\/bin:.*\/usr\/bin/)

    const withRecords = spawnSync(
      "bash",
      [
        scriptPath,
        "--print-unit",
        "--root",
        workspace,
        "--entry",
        fakeEntry,
        "--node",
        "/opt/node/bin/node",
        "--port",
        "4273",
        "--records-url",
        "http://127.0.0.1:4180",
      ],
      { encoding: "utf8", env: baseEnv },
    )
    assert.equal(withRecords.status, 0, withRecords.stderr)
    assert.match(withRecords.stdout, /Environment="PATH=\/opt\/node\/bin:/)
    assert.match(withRecords.stdout, /Environment="REQCOON_RECORDS_URL=http:\/\/127\.0\.0\.1:4180"/)
    assert.match(withRecords.stdout, /--port 4273 --no-open/)
  })

  it("refuses unknown arguments, invalid ports, missing values, and missing builds loudly", () => {
    const dir = makeTempDir()
    const fakeEntry = join(dir, "cli.js")
    writeFileSync(fakeEntry, "// entry\n")

    const unknown = spawnSync("bash", [scriptPath, "--bogus"], { encoding: "utf8" })
    assert.equal(unknown.status, 2)
    assert.match(unknown.stderr, /REFUSED:.*--bogus/)
    assert.match(unknown.stderr, /The way out:/)

    const missingVal = spawnSync("bash", [scriptPath, "--port"], { encoding: "utf8" })
    assert.equal(missingVal.status, 2)
    assert.match(missingVal.stderr, /REFUSED:.*--port/)

    for (const badPort of ["0", "70000", "abc"]) {
      const bad = spawnSync("bash", [scriptPath, "--print-unit", "--root", dir, "--entry", fakeEntry, "--port", badPort], {
        encoding: "utf8",
      })
      assert.equal(bad.status, 2)
      assert.match(bad.stderr, /REFUSED:.*--port/)
    }

    const missingBuild = spawnSync(
      "bash",
      [scriptPath, "--print-unit", "--root", dir, "--entry", join(dir, "missing.js")],
      { encoding: "utf8" },
    )
    assert.equal(missingBuild.status, 1)
    assert.match(missingBuild.stderr, /REFUSED:.*build of reqcoon is missing/)
  })
})
