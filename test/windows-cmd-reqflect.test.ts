import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, it } from "node:test"
import { runReqflectCommand } from "../src/cli-reqflect.js"
import { resolveReqflectBinary } from "../src/reqflect-runtime.js"

const tempDirs: string[] = []
const savedEnv = new Map<string, string | undefined>()

function makeTempDir(prefix = "reqcoon-win-cmd-"): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

function setTempEnv(key: string, value: string | undefined): void {
  if (!savedEnv.has(key)) savedEnv.set(key, process.env[key])
  if (value === undefined) delete process.env[key]
  else process.env[key] = value
}

afterEach(() => {
  for (const [key, prev] of savedEnv.entries()) {
    if (prev === undefined) delete process.env[key]
    else process.env[key] = prev
  }
  savedEnv.clear()
  while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true })
})

describe("Windows .cmd shim execution in reqcoon reqflect bridge", { skip: process.platform !== "win32" }, () => {
  it("resolves and runs reqflect.cmd on Windows PATH", async () => {
    const root = makeTempDir()
    const binDir = join(root, "dir with spaces (1)")
    mkdirSync(binDir, { recursive: true })
    const logFile = join(root, "args.json")

    writeFileSync(join(binDir, "reqflect"), "#!/bin/sh\nexit 99\n")
    writeFileSync(
      join(binDir, "fake-reqflect.js"),
      `require('node:fs').writeFileSync(${JSON.stringify(logFile)}, JSON.stringify(process.argv.slice(2)));\n`,
    )
    writeFileSync(
      join(binDir, "reqflect.cmd"),
      `@ECHO OFF\r\n"${process.execPath}" "%~dp0\\fake-reqflect.js" %*\r\n`,
    )

    setTempEnv("PATH", `${binDir};${process.env.SystemRoot ?? "C:\\Windows"}\\System32`)
    setTempEnv("PATHEXT", ".COM;.EXE;.BAT;.CMD")
    setTempEnv("REQCOON_REQFLECT_BIN", "reqflect")

    assert.equal(resolveReqflectBinary("reqflect"), join(binDir, "reqflect.cmd"))
    const code = await runReqflectCommand(["feedback", "SRQ-REQ-001", "--kind", "requirement"], {
      root,
      runCommand: async () => 0,
    })
    assert.equal(code, 0)
    assert.deepEqual(JSON.parse(readFileSync(logFile, "utf8")), [
      "feedback",
      "SRQ-REQ-001",
      "--kind",
      "requirement",
      "--root",
      root,
    ])
  })
})
