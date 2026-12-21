import { strict as assert } from "node:assert"
import { spawnSync } from "node:child_process"
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test, type TestContext } from "node:test"
import { fileURLToPath } from "node:url"
import { queryOntology, readWorkspaceOntology, workspaceOntology } from "../src/core/ontology.js"
import { validateOntology, type OntologyReferences } from "../src/core/ontology-validation.js"
import { evaluateWorkspace } from "../src/core/report.js"
import { searchRequirements } from "../src/core/search.js"
import { showRequirements } from "../src/core/show.js"
import { click, renderCockpitInDom } from "./dom.js"

const first = { id: "land", label: "Branch landing", definition: "Integrate work.", aliases: ["finish"], srqs: ["SRQ-A-001"] }
const second = { id: "batch", label: "Batch landing", definition: "Land a batch.", broader: "land", srqs: ["SRQ-B-003"] }
const link = { consumer: "SRQ-B-003", provider: "SRQ-A-001" }
const graph = { version: 1, concepts: [first, second], dependsOn: [link] }
const rows = [{ id: link.provider, project: "a" }, { id: link.consumer, project: "b" }]

/** The requirements the ontology of a test may link to. */
function referencesOf(
  requirements: readonly { id: string; project: string }[],
  extra: { visions?: readonly { id: string; project: string }[]; prqs?: readonly { id: string; project: string }[] } = {},
): OntologyReferences {
  const toMap = (refs: readonly { id: string; project: string }[]) => {
    const map = new Map<string, { id: string; project: string } | null>()
    // An id that two projects hold is ambiguous, and an ambiguous id is no reference at all.
    for (const ref of refs) map.set(ref.id, map.has(ref.id) ? null : ref)
    return map
  }
  return {
    srqs: toMap(requirements),
    visions: toMap(extra.visions ?? []),
    prqs: toMap(extra.prqs ?? []),
  }
}

/** The index of a sound ontology — the test fails when the ontology of the test is broken. */
function indexOf(graph: unknown, references: OntologyReferences) {
  const validation = validateOntology(graph, references)
  if (!validation.valid) assert.fail("the ontology of the test must be valid: " + validation.diagnostics.join("; "))
  return validation.index
}

/** The problems of a broken ontology. */
function diagnosticsOf(graph: unknown, references: OntologyReferences): readonly string[] {
  const validation = validateOntology(graph, references)
  assert.equal(validation.valid, false, "the ontology of the test must be broken")
  return validation.valid ? [] : validation.diagnostics
}

test("SRQ-REQ-082 resolves labels, aliases, hierarchy and both ends of a direct link", () => {
  const index = indexOf(graph, referencesOf(rows))
  for (const q of ["Land", "branch  landing", " FINISH ", "srq-a-001"]) {
    const view = queryOntology(index, q)
    assert.deepEqual(view.concepts, [first])
    assert.deepEqual(view.dependsOn, [link])
    assert.deepEqual(view.requirements, rows)
  }
  assert.deepEqual(queryOntology(index, link.consumer).dependsOn, [link])
  assert.deepEqual(queryOntology(index, "batch").concepts, [second])
  assert.throws(() => queryOntology(index, "unrelated"), /unknown/i)
})

test("only explicit links convey dependency and only referenced SRQs must be unique", () => {
  const unrelated = { id: "SRQ-Z-002", project: "z" }
  const index = indexOf({ ...graph, dependsOn: [] }, referencesOf([...rows, unrelated, unrelated]))
  const view = queryOntology(index, "finish")
  assert.deepEqual(view.dependsOn, [])
  assert.deepEqual(view.requirements, [rows[0]])
  assert.match(
    diagnosticsOf(graph, referencesOf([...rows, rows[0]])).join("; "),
    /ambiguous SRQ SRQ-A-001/,
  )
})

test("a broken file names every problem with its place in the file", () => {
  const broken: Record<string, unknown>[] = [
    { version: 2 },
    { concepts: [] },
    { dependsOn: null },
    { dependsOn: [link, link] },
    { dependsOn: [{ ...link, provider: link.consumer }] },
    { dependsOn: [{ ...link, provider: "SRQ-M-004" }] },
    { concepts: [first, first] },
    { concepts: [first, { ...second, label: "Finish" }] },
    { concepts: [first, { ...second, aliases: "x" }] },
    { concepts: [{ ...first, srqs: ["SRQ-M-004"] }] },
    { concepts: [first, { ...second, broader: "missing" }] },
    { concepts: [{ ...first, broader: "batch" }, second] },
    { concepts: [first, { ...second, aliases: [link.consumer] }] },
    { concepts: [{ ...first, typo: true }] },
  ]
  for (const patch of broken) {
    const diagnostics = diagnosticsOf({ ...graph, ...patch }, referencesOf(rows))
    assert.ok(diagnostics.length > 0, "the broken file must name a problem")
    for (const diagnostic of diagnostics) {
      assert.match(diagnostic, /^(root|concepts\[\d+\]|dependsOn\[\d+\])/, diagnostic)
    }
  }
})

test("an unknown reference and an empty link are named with the place they sit in", () => {
  const diagnostics = diagnosticsOf(
    { ...graph, concepts: [{ ...first, srqs: ["SRQ-M-004", ""] }] },
    referencesOf(rows),
  )
  assert.match(diagnostics.join("; "), /concepts\[0\]\.srqs\[0\]: unknown SRQ SRQ-M-004/)
  assert.match(diagnostics.join("; "), /concepts\[0\]\.srqs\[1\]: empty SRQ link/)
})

test("a concept without links is valid — the links are absent, not broken", () => {
  const validation = validateOntology(
    { version: 1, concepts: [{ id: "empty", label: "Empty", definition: "No links yet." }], dependsOn: [] },
    referencesOf(rows),
  )
  assert.ok(validation.valid)
  assert.deepEqual(validation.index.concepts.get("empty")!.srqs, [])
  assert.deepEqual(validation.index.edges, [])
})

test("supports structured avoid terms and optional vision/PRQ links on concepts", () => {
  const extra = {
    visions: [{ id: "VIS-A-001", project: "a" }],
    prqs: [{ id: "PRQ-A-001", project: "a" }],
  }
  const concept = {
    id: "tool-a",
    label: "tool-a",
    avoid: ["Tool-A", "TOOL-A"],
    definition: "A tool concept.",
    visions: ["VIS-A-001"],
    prqs: ["PRQ-A-001"],
  }
  const index = indexOf({ version: 1, concepts: [concept], dependsOn: [] }, referencesOf(rows, extra))
  const view = queryOntology(index, "VIS-A-001")
  assert.equal(view.concepts.length, 1)
  assert.deepEqual(view.concepts[0]!.avoid, ["Tool-A", "TOOL-A"])
  assert.deepEqual(view.concepts[0]!.visions, ["VIS-A-001"])
  assert.deepEqual(view.concepts[0]!.prqs, ["PRQ-A-001"])

  assert.match(
    diagnosticsOf({ version: 1, concepts: [{ ...concept, avoid: ["tool-a"] }], dependsOn: [] }, referencesOf(rows, extra)).join("; "),
    /avoid term matches own label/i,
  )
  assert.match(
    diagnosticsOf({ version: 1, concepts: [{ ...concept, visions: ["VIS-Z-999"] }], dependsOn: [] }, referencesOf(rows, extra)).join("; "),
    /unknown VIS/i,
  )
})

/**
 * Build the workspace of a test: the projects of its rows and the ontology of its graph.
 *
 * The workspace is isolated from the machine: a test never reads the workspace of the user.
 */
function makeOntologyWorkspace(
  t: TestContext,
  fixture: { graph?: unknown; rows?: readonly { id: string; project: string }[] } = {},
) {
  const root = mkdtempSync(join(tmpdir(), "ontology-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const config = join(root, ".reqcoon")
  mkdirSync(join(config, "projects"), { recursive: true })
  writeFileSync(join(config, "ontology.json"), JSON.stringify(fixture.graph ?? graph))
  for (const { id, project } of fixture.rows ?? rows) {
    // The manifest names the prefix of its project; the id of the requirement carries it.
    const system = { id: project, name: project, prefix: id.split("-")[1], root: "../../" + project }
    writeFileSync(join(config, "projects", project + ".json"), JSON.stringify({ system, links: [] }))
    const dir = join(root, project, ".specify/system-requirements")
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, "spec.md"), "| " + id + " | Do work | Test | UC-A-001 | implemented |\n")
  }
  const cli = fileURLToPath(new URL("../src/cli.js", import.meta.url))
  return { root, cli }
}

test("CLI checks real project manifests and rejects a removed requirement", t => {
  const { root, cli } = makeOntologyWorkspace(t)
  const run = (...args: string[]) => spawnSync(process.execPath, [cli, "ontology", "--root", root, ...args], { encoding: "utf8" })
  const check = run("--check")
  assert.equal(check.status, 0, check.stderr)
  assert.deepEqual(JSON.parse(run("finish", "--json").stdout).dependsOn, [link])
  assert.match(run("SRQ-A-001").stdout, /SRQ-B-003.*SRQ-A-001/)
  assert.notEqual(run("--check", "finish").status, 0)
  writeFileSync(join(root, "b/.specify/system-requirements/spec.md"), "")
  const broken = run("--check")
  assert.notEqual(broken.status, 0)
  assert.match(broken.stderr, /SRQ-B-003/)
})

test("the reader says absent, invalid and valid for the file of the workspace", t => {
  const { root } = makeOntologyWorkspace(t)
  const path = join(root, ".reqcoon/ontology.json")
  assert.equal(readWorkspaceOntology(root).state, "valid")

  writeFileSync(path, JSON.stringify({ ...graph, concepts: [{ ...first, srqs: ["SRQ-M-404"] }] }))
  const invalid = readWorkspaceOntology(root)
  assert.equal(invalid.state, "invalid")
  assert.deepEqual(invalid.concepts, [])
  assert.deepEqual(invalid.dependsOn, [])
  assert.match(invalid.diagnostics.join("; "), /unknown SRQ SRQ-M-404/)

  rmSync(path)
  const absent = readWorkspaceOntology(root)
  assert.equal(absent.state, "absent")
  assert.deepEqual(absent.diagnostics, [])
})

test("the legacy entry point of the reader refuses an ontology it cannot trust", t => {
  const { root } = makeOntologyWorkspace(t)
  const path = join(root, ".reqcoon/ontology.json")
  assert.equal(workspaceOntology(root, "finish").concepts.length, 1)

  writeFileSync(path, JSON.stringify({ ...graph, typo: true }))
  assert.throws(() => workspaceOntology(root, "finish"), /unknown field typo/)

  rmSync(path)
  assert.throws(() => workspaceOntology(root, "finish"), /no ontology file/)
})

test("the report publishes the state and the validated dependencies of the ontology", t => {
  const { root } = makeOntologyWorkspace(t)
  const report = evaluateWorkspace(root)
  assert.equal(report.ontology.state, "valid")
  assert.deepEqual(report.ontology.dependsOn, [
    { consumer: "SRQ-B-003", consumerProject: "b", provider: "SRQ-A-001", providerProject: "a" },
  ])
  assert.equal(report.ontology.concepts.length, 2)

  writeFileSync(join(root, ".reqcoon/ontology.json"), JSON.stringify({ ...graph, typo: true }))
  const broken = evaluateWorkspace(root)
  assert.equal(broken.ontology.state, "invalid")
  assert.match(broken.ontology.diagnostics.join("; "), /root: unknown field typo/)
  assert.deepEqual(broken.ontology.dependsOn, [])
})

test("the show and the search carry the state of the ontology and keep their keyword matches", t => {
  const { root } = makeOntologyWorkspace(t)
  const path = join(root, ".reqcoon/ontology.json")

  const valid = showRequirements(root, { ids: [link.consumer] })
  assert.equal(valid.ontology.state, "valid")
  assert.deepEqual(valid.ontology.diagnostics, [])
  assert.equal(valid.ontologyWarning, undefined)

  writeFileSync(path, JSON.stringify({ ...graph, concepts: [{ ...first, srqs: ["SRQ-M-404"] }] }))
  const broken = showRequirements(root, { ids: [link.consumer] })
  assert.equal(broken.ontology.state, "invalid")
  assert.match(broken.ontology.diagnostics.join("; "), /unknown SRQ SRQ-M-404/)
  assert.match(broken.ontologyWarning ?? "", /unknown SRQ SRQ-M-404/)
  assert.match(broken.ontologyWarning ?? "", /ontology --check/)
  assert.equal(broken.items.length, 1, "the requirement itself is still shown")

  const found = searchRequirements(root, { query: "work" })
  assert.equal(found.ontology.state, "invalid")
  assert.match(found.ontologyWarning ?? "", /unknown SRQ SRQ-M-404/)
  assert.ok(found.matches.length > 0, "the keyword matches survive a broken ontology")
})

test("SRQ-REQ-082 ordinary show returns only visible direct dependencies in either direction", t => {
  const { root, cli } = makeOntologyWorkspace(t)
  const show = (...args: string[]) =>
    spawnSync(process.execPath, [cli, "show", "--root", root, ...args], { encoding: "utf8" })
  const result = show(link.consumer, link.provider, "--chain", "--tests", "--json")
  assert.equal(result.status, 0, result.stderr)
  const [consumer, provider] = JSON.parse(result.stdout).items
  assert.deepEqual(consumer.dependsOn, [rows[0]])
  assert.deepEqual(provider.requiredBy, [rows[1]])
  assert.equal(provider.dependsOn, undefined)
  assert.ok(consumer.chain && consumer.testsInfo)
  assert.match(show(link.consumer).stdout, /Depends on: SRQ-A-001 \[a\]/)
  assert.match(show(link.provider).stdout, /Required by: SRQ-B-003 \[b\]/)
  assert.doesNotMatch(show(link.provider, "--project", "a").stdout, /SRQ-B-003/)
  const scoped = showRequirements(root, { ids: [link.provider], allowProjects: new Set(["a"]) })
  assert.doesNotMatch(JSON.stringify(scoped.items), /SRQ-B-003/)

  const third = "SRQ-A-002"
  const spec = join(root, "a/.specify/system-requirements/spec.md")
  appendFileSync(spec, "| " + third + " | Other | Test | UC-A-001 | implemented |\n")
  const path = join(root, ".reqcoon/ontology.json")
  writeFileSync(path, JSON.stringify({
    ...graph, dependsOn: [link, { consumer: link.provider, provider: third }],
  }))
  assert.doesNotMatch(show(link.consumer).stdout, /SRQ-A-002/)
  writeFileSync(path, "{}")
  const invalid = show(link.consumer)
  assert.equal(invalid.status, 0)
  assert.match(invalid.stdout, /ontology --check/)
  assert.match(invalid.stdout, /Do work/)
  assert.doesNotMatch(invalid.stdout, /SRQ-A-001/)
})

/**
 * The interface of the workspace: rattorney publishes the contract state of a session to
 * rizzstructions, and rizzstructions stores that state for the session.
 */
const realInterface = { consumer: "SRQ-RAT-139", provider: "SRQ-RIZ-040" }

test("SRQ-REQ-082 the one-hop scope of a real interface resolves in both directions", t => {
  const { root, cli } = makeOntologyWorkspace(t, {
    graph: {
      version: 1,
      concepts: [{
        id: "rattorney",
        label: "rattorney",
        definition: "The attorney of the requests of a session.",
        srqs: [realInterface.consumer],
      }],
      dependsOn: [{ consumer: realInterface.consumer, provider: realInterface.provider }],
    },
    rows: [
      { id: realInterface.consumer, project: "rattorney" },
      { id: realInterface.provider, project: "rizzstructions" },
    ],
  })
  const run = (...args: string[]) =>
    spawnSync(process.execPath, [cli, ...args, "--root", root], { encoding: "utf8" })

  assert.equal(run("ontology", "--check").status, 0)
  assert.match(run("ontology", realInterface.consumer).stdout, /SRQ-RAT-139 depends on SRQ-RIZ-040/)
  assert.match(run("show", realInterface.consumer).stdout, /Depends on: SRQ-RIZ-040 \[rizzstructions\]/)
  assert.match(run("show", realInterface.provider).stdout, /Required by: SRQ-RAT-139 \[rattorney\]/)
  // The scope of one hop: the provider of another project stays out of the answer.
  assert.doesNotMatch(run("show", realInterface.consumer, "--project", "rattorney").stdout, /SRQ-RIZ-040/)
})

/** The product requirement and the use case of the fixture — the Cockpit needs them to show a node. */
function withPrqAndUc(root: string): void {
  const aIntent = join(root, "a/.specify/intent")
  const aUc = join(root, "a/.specify/use-cases")
  mkdirSync(aIntent, { recursive: true })
  mkdirSync(aUc, { recursive: true })
  writeFileSync(join(aIntent, "PRQ-A-001.md"), "# PRQ-A-001 — Branch landing\n")
  writeFileSync(join(aUc, "UC-A-001.md"), "# UC-A-001 — Land work\n**Required by:** PRQ-A-001\n")
}

test("Cockpit SRQ detail window renders linked ontology concepts and dependsOn contracts", t => {
  const { root } = makeOntologyWorkspace(t)
  withPrqAndUc(root)

  const window = renderCockpitInDom(root)
  const srqOpen = window.document.querySelector('.node-card[data-kind="SRQ"][data-id="SRQ-A-001"] .node-open')
  assert.ok(srqOpen, "SRQ-A-001 card must have a detail open button")
  click(window, srqOpen)

  const ontCard = window.document.querySelector('[data-srq-ontology="SRQ-A-001"]')
  assert.ok(ontCard, "SRQ detail window must render the ontology card")
  const text = ontCard.textContent || ""
  assert.match(text, /Branch landing/)
  assert.match(text, /Required by/)
  assert.match(text, /SRQ-B-003/)
  assert.match(text, /\[b\]/)
})

test("Cockpit SRQ detail window names the problems of a broken ontology", t => {
  const { root } = makeOntologyWorkspace(t)
  withPrqAndUc(root)
  writeFileSync(
    join(root, ".reqcoon/ontology.json"),
    JSON.stringify({ ...graph, concepts: [{ ...first, srqs: ["SRQ-M-404"] }] }),
  )

  const window = renderCockpitInDom(root)
  const srqOpen = window.document.querySelector('.node-card[data-kind="SRQ"][data-id="SRQ-A-001"] .node-open')
  assert.ok(srqOpen, "SRQ-A-001 card must have a detail open button")
  click(window, srqOpen)

  const ontCard = window.document.querySelector('[data-srq-ontology="SRQ-A-001"]')
  assert.ok(ontCard, "SRQ detail window must render the ontology card")
  const text = ontCard.textContent || ""
  assert.match(text, /invalid/)
  assert.match(text, /unknown SRQ SRQ-M-404/)
})
