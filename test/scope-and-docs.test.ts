import { strict as assert } from "node:assert"
import { writeConfig } from "./write-config.js"
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, it } from "node:test"
import { loadSystemManifest } from "../src/core/manifest.js"
import { evaluateSystem, evaluateWorkspace } from "../src/core/report.js"
import { renderCockpitHtml } from "../src/ui/page.js"

/**
 * Proves TST-REQ-014, TST-REQ-015 — the system requirements whose proof this suite carries.
 */
describe("semantic [scope], multi-directory [paths], and docs_url", () => {
  it("slices a shared requirement tree cleanly by epic ownership and composes extra directories", () => {
    const tmp = mkdtempSync(join(tmpdir(), "reqcoon-scope-"))
    try {
      const shared = join(tmp, "shared")
      const extra = join(tmp, "extra")
      mkdirSync(join(shared, "intent"), { recursive: true })
      mkdirSync(join(shared, "epics"), { recursive: true })
      mkdirSync(join(shared, "use-cases"), { recursive: true })
      mkdirSync(join(shared, "system-requirements"), { recursive: true })
      mkdirSync(join(extra, "use-cases"), { recursive: true })
      mkdirSync(join(extra, "system-requirements"), { recursive: true })

      writeFileSync(join(shared, "intent", "PRQ-PLT-001.md"), "# PRQ-PLT-001 — Shared Vision\n")
      writeFileSync(join(shared, "intent", "PRQ-PLT-002.md"), "# PRQ-PLT-002 — Platform Only\n")
      writeFileSync(join(shared, "epics", "EPI-PLT-001.md"), "# EPI-PLT-001 — Platform\n**Required by:** PRQ-PLT-002\n")
      writeFileSync(join(shared, "epics", "EPI-PLT-009.md"), "# EPI-PLT-009 — Assistant\n**Required by:** PRQ-PLT-001\n")
      writeFileSync(join(shared, "use-cases", "UC-PLT-001.md"), "# UC-PLT-001 — Host\n**Epic:** EPI-PLT-001\n**Required by:** PRQ-PLT-002\n")
      writeFileSync(join(shared, "use-cases", "UC-PLT-016.md"), "# UC-PLT-016 — Mail\n**Epic:** EPI-PLT-009\n**Required by:** PRQ-PLT-001\n")
      writeFileSync(join(extra, "use-cases", "UC-MAR-028.md"), "# UC-MAR-028 — Scoped IDE\n**Epic:** EPI-PLT-009\n**Required by:** PRQ-PLT-001\n")

      writeFileSync(
        join(shared, "system-requirements", "platform.md"),
        "| SRQ-PLT-001 | Host runs | Check host | UC-PLT-001 | verified |\n| SRQ-PLT-002 | Shared backup | Check backup | UC-PLT-001, UC-PLT-016 | verified |\n",
      )
      writeFileSync(
        join(shared, "system-requirements", "assistant.md"),
        "| SRQ-AST-001 | Collect mail | Check mail | UC-PLT-016 | open |\n",
      )
      writeFileSync(
        join(extra, "system-requirements", "ide.md"),
        "| SRQ-IDE-001 | Read allowlist only | Check deny | UC-MAR-028 | proposed |\n",
      )

      const marvinToml = join(tmp, "marvin.json")
      writeConfig(marvinToml, {
        system: {
          id: "marvin",
          name: "Marvin",
          docs_url: "https://docs.example.test/marvin",
          root: "."
        },
        paths: {
          intent: "shared/intent",
          epics: "shared/epics",
          use_cases: ["shared/use-cases", "extra/use-cases"],
          requirements: ["shared/system-requirements", "extra/system-requirements"]
        },
        scope: {
          epics: ["EPI-PLT-009"]
        }
      })

      const boardToml = join(tmp, "board.json")
      writeConfig(boardToml, {
        system: {
          id: "board",
          name: "Board",
          docs_url: "https://docs.example.test/board",
          root: "."
        },
        paths: {
          intent: "shared/intent",
          epics: "shared/epics",
          use_cases: "shared/use-cases",
          requirements: "shared/system-requirements"
        },
        scope: {
          exclude_epics: ["EPI-PLT-009"]
        }
      })

      const marvinManifest = loadSystemManifest(marvinToml)
      assert.equal(marvinManifest.docsUrl, "https://docs.example.test/marvin")
      const marvin = evaluateSystem(marvinManifest)
      assert.equal(marvin.docsUrl, "https://docs.example.test/marvin")
      assert.deepEqual(marvin.prqs.map((p) => p.id), ["PRQ-PLT-001"])
      assert.deepEqual(marvin.prqs[0]!.epics.map((e) => e.id), ["EPI-PLT-009"])
      assert.deepEqual(marvin.prqs[0]!.epics[0]!.ucs.map((u) => u.id), ["UC-MAR-028", "UC-PLT-016"])
      assert.deepEqual(marvin.srqs.map((s) => s.id).sort(), ["SRQ-AST-001", "SRQ-IDE-001", "SRQ-PLT-002"])
      assert.equal(marvin.findings.filter((f) => f.kind === "unknown-uc").length, 0)

      const board = evaluateSystem(loadSystemManifest(boardToml))
      assert.deepEqual(board.prqs.flatMap((p) => p.epics.map((e) => e.id)), ["EPI-PLT-001"])
      assert.deepEqual(board.srqs.map((s) => s.id).sort(), ["SRQ-PLT-001", "SRQ-PLT-002"])
      assert.equal(board.findings.filter((f) => f.kind === "unknown-uc").length, 0)

      const ws = evaluateWorkspace(tmp, [boardToml, marvinToml])
      const html = renderCockpitHtml(ws)
      assert.ok(html.includes("https://docs.example.test/marvin"))
      assert.ok(html.includes("docs-link"))
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  it("reports the AI provenance and the AI reason from both frontmatter and inline SRQ state", () => {
    const tmp = mkdtempSync(join(tmpdir(), "reqcoon-aigen-"))
    try {
      mkdirSync(join(tmp, "docs/requirements/epics"), { recursive: true })
      mkdirSync(join(tmp, "docs/requirements/use-cases"), { recursive: true })
      mkdirSync(join(tmp, "docs/requirements/system-requirements"), { recursive: true })

      writeFileSync(join(tmp, "docs/requirements/intent.md"), "---\ndraft_state: ai-generated\nai_reason: \"Bootstrapped from source code.\"\n---\n# PRQ-AI-001 — Intent\n")
      writeFileSync(join(tmp, "docs/requirements/epics/EPI-AI-001.md"), "# EPI-AI-001 — Epic\n**Required by:** PRQ-AI-001\n")
      writeFileSync(join(tmp, "docs/requirements/use-cases/UC-AI-001.md"), "---\ndraft_state: ai-generated\nai_reason: \"Drafted from verbal plan.\"\n---\n# UC-AI-001 — UC\n**Epic:** EPI-AI-001\n**Required by:** PRQ-AI-001\n")
      writeFileSync(
        join(tmp, "docs/requirements/system-requirements/mod.md"),
        "| SRQ-AI-001 | Row one | Check one | UC-AI-001 | ai-generated: Created from newly added scope feature. |\n",
      )
      const manifestPath = join(tmp, "alignment.json")
      writeConfig(manifestPath, {
        system: { id: "demo", name: "Demo", root: "." },
        paths: { base: "docs/requirements" },
      })

      const rep = evaluateSystem(loadSystemManifest(manifestPath))
      assert.equal(rep.rollup.aiGenerated, 1)
      assert.equal(rep.rollup.state, "stale")
      // The provenance of an AI draft is metadata: the requirement still gets the
      // truthful automated state (nothing was ever audited against it).
      assert.equal(rep.srqs[0]!.isAiDraft, true)
      assert.equal(rep.srqs[0]!.alignmentState, "stale")
      assert.equal(rep.srqs[0]!.aiReason, "Created from newly added scope feature.")
      assert.equal(rep.prqs[0]!.aiReason, "Bootstrapped from source code.")

      const html = renderCockpitHtml(evaluateWorkspace(tmp, [manifestPath]))
      assert.ok(html.includes("Created from newly added scope feature."))
      assert.ok(html.includes("lc-provenance-mark"))
      assert.ok(html.includes("--status-ai-draft"))
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })
})
