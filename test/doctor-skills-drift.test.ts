import assert from "node:assert/strict"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import test from "node:test"
import { readCmoniqToolsRegistry, upsertCmoniqToolEntry } from "@cmoniq/cmoniq-config"
import { idePluginSlot, isolatedIdeEnv, resolveInterfaceModulePath, skillAreaDir } from "@cmoniq/cmoniq-ide-adapter"
import { loadRizzdeck, rizzplayPath } from "@cmoniq/cmoniq-rizzler"
import { reqcoonDeckFolder } from "../src/cli-lifecycle.js"
import { runReqcoonDoctor, runReqcoonUpdate } from "../src/cli-lifecycle-doctor.js"

function makeDeliveredMachine() {
  const root = mkdtempSync(join(tmpdir(), "reqcoon-doctor-drift-"))
  const ide = isolatedIdeEnv(root)
  const env: NodeJS.ProcessEnv = {
    ...ide,
    CMONIQ_TOOLS_FILE: join(ide.XDG_CONFIG_HOME, "cmoniq", "cmoniq-tools.json"),
    RIZZSTRUCTIONS_CONFIG_DIR: join(root, "rizzstructions"),
  }
  mkdirSync(join(ide.XDG_CONFIG_HOME, "opencode", "plugins"), { recursive: true })
  const slot = idePluginSlot("opencode", resolveInterfaceModulePath(), env)
  for (const file of slot.files) {
    mkdirSync(dirname(file.path), { recursive: true })
    writeFileSync(file.path, file.content, "utf8")
  }
  upsertCmoniqToolEntry(env.CMONIQ_TOOLS_FILE!, "rizzstructions", {
    package: "@cmoniq/cmoniq-rizzstructions",
    enabled: true,
  })
  return {
    root,
    env,
    registryPath: env.CMONIQ_TOOLS_FILE!,
    opencodeSkillsDir: skillAreaDir("opencode", env),
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  }
}

test("reqcoon doctor names concrete drift causes for rizzplays, leftOver, and recordedMissing without empty parentheses (WF-REQ-13)", () => {
  const m = makeDeliveredMachine()
  try {
    runReqcoonUpdate({ env: m.env, ide: "opencode" })
    const clean = runReqcoonDoctor({ env: m.env, ide: "opencode" })
    assert.equal(clean.ok, true)

    // 1. Missing rizzplay
    const storedRizzplay = rizzplayPath(m.env, "reqcoon", "tools+cli")
    const altRizzplay = rizzplayPath(m.env, "reqcoon", "any")
    rmSync(storedRizzplay, { force: true })
    rmSync(altRizzplay, { force: true })
    const missingRizzplay = runReqcoonDoctor({ env: m.env, ide: "opencode" })
    const rizzplayCheck = missingRizzplay.checks.find((c) => c.name === "skills")
    assert.equal(rizzplayCheck?.ok, false)
    assert.doesNotMatch(rizzplayCheck?.detail ?? "", /\(\)/)
    assert.match(rizzplayCheck?.detail ?? "", /rizzplay/i)

    runReqcoonUpdate({ env: m.env, ide: "opencode" })

    // 2. recordedMissing
    const entry = readCmoniqToolsRegistry(m.registryPath).tools["reqcoon"]!
    const ghostSkill = join(m.root, "removed-ide", "skills", "use-reqcoon", "SKILL.md")
    upsertCmoniqToolEntry(m.registryPath, "reqcoon", { ...entry, nativeSkills: [ghostSkill] })
    const recordedMissingDoc = runReqcoonDoctor({ env: m.env, ide: "opencode" })
    const recordedCheck = recordedMissingDoc.checks.find((c) => c.name === "skills")
    assert.equal(recordedCheck?.ok, false)
    assert.doesNotMatch(recordedCheck?.detail ?? "", /\(\)/)
    assert.match(recordedCheck?.detail ?? "", /recorded/i)

    runReqcoonUpdate({ env: m.env, ide: "opencode" })
    assert.equal(runReqcoonDoctor({ env: m.env, ide: "opencode" }).ok, true)

    // 3. Untracked leftover rizzdeck-generated skill is reported concretely and resolved by reqcoon update
    const deck = loadRizzdeck(reqcoonDeckFolder()!)
    const firstSkill = deck.skills[0]!
    const leftOverFile = join(m.opencodeSkillsDir, firstSkill.id, "SKILL.md")
    mkdirSync(dirname(leftOverFile), { recursive: true })
    writeFileSync(
      leftOverFile,
      [
        "---",
        `name: ${JSON.stringify(firstSkill.id)}`,
        'description: "Earlier generated reqcoon skill."',
        'license: "Apache-2.0"',
        "---",
        "",
        `# ${firstSkill.title}`,
        "",
      ].join("\n"),
      "utf8",
    )

    const leftOverDoc = runReqcoonDoctor({ env: m.env, ide: "opencode" })
    const leftOverCheck = leftOverDoc.checks.find((c) => c.name === "skills")
    assert.equal(leftOverCheck?.ok, false)
    assert.doesNotMatch(leftOverCheck?.detail ?? "", /\(\)/)
    assert.match(leftOverCheck?.detail ?? "", /left over/i)
    assert.equal(leftOverCheck?.remediation, "reqcoon update")

    runReqcoonUpdate({ env: m.env, ide: "opencode" })
    assert.equal(existsSync(leftOverFile), false)
    assert.equal(runReqcoonDoctor({ env: m.env, ide: "opencode" }).ok, true)

    // 4. Developer-authored colliding skill is kept and gets non-looping remediation
    const devText = `---\nname: ${firstSkill.id}\ndescription: Custom local skill.\n---\n\nMine.\n`
    mkdirSync(dirname(leftOverFile), { recursive: true })
    writeFileSync(leftOverFile, devText, "utf8")
    runReqcoonUpdate({ env: m.env, ide: "opencode" })
    assert.equal(readFileSync(leftOverFile, "utf8"), devText)

    const devDoc = runReqcoonDoctor({ env: m.env, ide: "opencode" })
    const devCheck = devDoc.checks.find((c) => c.name === "skills")
    assert.equal(devCheck?.ok, false)
    assert.doesNotMatch(devCheck?.detail ?? "", /\(\)/)
    assert.notEqual(devCheck?.remediation, "reqcoon update")
    assert.match(devCheck?.remediation ?? "", new RegExp(firstSkill.id))
  } finally {
    m.cleanup()
  }
})
