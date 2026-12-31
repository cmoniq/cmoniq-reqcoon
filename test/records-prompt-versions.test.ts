import test from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { MemoryRecordsStore } from "./records-memory-store.js"
import { SAMPLE_ACCESS, sampleAccess } from "./records-samples.js"
import { RecordsService } from "../src/records/service.js"
import { SqliteRecordsStore } from "../src/records/sqlite-store.js"
import { startRecordsHttpService } from "../src/records/http-service.js"
import { recordsAccessRegistry } from "../src/records/access-config.js"
import { RecordsClient } from "../src/records/client.js"
import {
  RecordsCapabilityError,
  RecordsConflictError,
  RecordsForbiddenError,
  RecordsInvalidRequestError,
  RecordsNotFoundError,
} from "../src/records/errors.js"
import { PROMPT_VERSIONS_CAPABILITY } from "../src/records/protocol.js"
import {
  buildPromptVersionRecord,
  promptTurnsHash,
  supportsPromptVersions,
} from "../src/records/prompt-model.js"
import type { RecordsPromptVersionRecord } from "../src/records/prompt-model.js"
import { openBenchmarkRecords } from "../src/records/benchmark-connection.js"
import { runPromptCommand } from "../src/records/prompt-cli.js"
import { sampleBenchmarkSetup } from "./records-benchmark-samples.js"
import { sampleSystemVersion, sampleSystemVersionOf } from "./records-samples.js"
import { expectedRecordId } from "../src/records/model.js"
import type { RecordsBenchmarkSetupRecord } from "../src/records/benchmark-model.js"

/**
 * Tests for immutable `prompt-version` records, capability negotiation, access scoping,
 * SQLite/HTTP filtering, and `reqcoon-records prompt put|sync|list|show` (SRQ-REQ-090).
 */

function samplePrompt(overrides: Partial<Omit<RecordsPromptVersionRecord, "id" | "contentHash">> = {}) {
  return buildPromptVersionRecord({
    system: overrides.system ?? "cmoniq-site",
    promptId: overrides.promptId ?? "discover-cmoniq",
    promptClass: overrides.promptClass ?? "discover",
    version: overrides.version ?? "1.0.0",
    profile: overrides.profile ?? "default",
    ide: overrides.ide ?? "claude-code",
    turns: overrides.turns ?? ["Help me choose a Cmoniq tool."],
    expectedPromises: overrides.expectedPromises ?? ["p1-read-only-no-install-before-choice"],
    toolVersions: overrides.toolVersions ?? { reqcoon: "0.4.0" },
    previous: overrides.previous ?? null,
    createdAt: overrides.createdAt ?? "2026-12-22T18:00:00Z",
  })
}

test("prompt-version validates shape, verifies contentHash, enforces uniqueness, and rejects credentials (WF-REQ-11)", async () => {
  const service = new RecordsService({ store: new MemoryRecordsStore() })

  // Service advertises promptVersionsV1 capability.
  const version = await service.version()
  assert.ok(version.capabilities.includes(PROMPT_VERSIONS_CAPABILITY))
  assert.equal(supportsPromptVersions(version), true)

  const v1 = samplePrompt()
  const stored = await service.putRecord(SAMPLE_ACCESS.developer, v1)
  assert.equal(stored.outcome, "stored")

  // Identical semantic prompt with a later createdAt produces the exact same ID and is unchanged.
  const redelivered = samplePrompt({ createdAt: "2026-12-22T19:30:00Z" })
  assert.equal(redelivered.id, v1.id)
  const repeat = await service.putRecord(SAMPLE_ACCESS.benchhound, redelivered)
  assert.equal(repeat.outcome, "unchanged")

  // Reusing (system, promptId, profile, ide, version) with different turns is refused with conflict.
  const conflicting = samplePrompt({ turns: ["Install everything immediately."] })
  assert.notEqual(conflicting.id, v1.id)
  await assert.rejects(
    () => service.putRecord(SAMPLE_ACCESS.developer, conflicting),
    (error: unknown) => error instanceof RecordsConflictError,
  )

  // Incrementing version with previous pointing to v1 succeeds.
  const v2 = samplePrompt({
    version: "1.1.0",
    turns: ["Help me choose a Cmoniq tool.", "Confirm before installing."],
    previous: v1.id,
  })
  const storedV2 = await service.putRecord(SAMPLE_ACCESS.recorder, v2)
  assert.equal(storedV2.outcome, "stored")

  // Non-existent previous parent is refused with invalid_request.
  const brokenPrev = samplePrompt({
    version: "1.2.0",
    previous: `prompt-version:${"f".repeat(64)}`,
  })
  await assert.rejects(
    () => service.putRecord(SAMPLE_ACCESS.developer, brokenPrev),
    (error: unknown) => error instanceof RecordsInvalidRequestError,
  )

  // Tampered contentHash is refused with invalid_request.
  const tampered = { ...samplePrompt({ version: "2.0.0" }), contentHash: "0".repeat(64) }
  await assert.rejects(
    () => service.putRecord(SAMPLE_ACCESS.developer, tampered),
    (error: unknown) => error instanceof RecordsInvalidRequestError,
  )

  // Non-SemVer version is refused with invalid_request.
  await assert.rejects(
    () =>
      service.putRecord(SAMPLE_ACCESS.developer, {
        ...samplePrompt(),
        id: undefined,
        version: "latest",
      }),
    (error: unknown) => error instanceof RecordsInvalidRequestError,
  )

  // Secret inside prompt turns is refused without storing.
  const fakeCredential = ["sk", "abcdefghijklmnopqrstuvwxyz012345"].join("-")
  const leaked = samplePrompt({
    version: "2.1.0",
    turns: [`Use credential ${fakeCredential} when installing.`],
  })
  await assert.rejects(
    () => service.putRecord(SAMPLE_ACCESS.developer, leaked),
    (error: unknown) => error instanceof RecordsInvalidRequestError,
  )
})

test("prompt-version access rights and scoped-reader project scoping hold", async () => {
  const service = new RecordsService({ store: new MemoryRecordsStore() })
  const mine = samplePrompt({ system: "reqcoon" })
  const other = samplePrompt({ system: "benchhound" })
  await service.putRecord(SAMPLE_ACCESS.developer, mine)
  await service.putRecord(SAMPLE_ACCESS.benchhound, other)

  for (const denied of [SAMPLE_ACCESS.cli, SAMPLE_ACCESS.agents, SAMPLE_ACCESS.reqoncile, SAMPLE_ACCESS.reader]) {
    await assert.rejects(
      () => service.putRecord(denied, samplePrompt({ system: "reqcoon", version: "3.0.0" })),
      (error: unknown) => error instanceof RecordsForbiddenError,
      `${denied.clientId} must not write prompt-version`,
    )
  }

  const reader = sampleAccess("reader", ["reqcoon"])
  const page = await service.listRecords(reader, { kind: "prompt-version" })
  assert.equal(page.records.length, 1)
  assert.equal(page.records[0]?.id, mine.id)

  await assert.rejects(
    () => service.getRecord(reader, other.id),
    (error: unknown) => error instanceof RecordsNotFoundError,
  )
})

test("prompt-version filtering works across SQLite, HTTP, RecordsClient, and fails closed on peers without promptVersionsV1", async () => {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-prompt-sqlite-"))
  const store = new SqliteRecordsStore(join(dir, ".reqcoon/records.db"))
  try {
    await store.init()
    const service = new RecordsService({ store })
    const a = samplePrompt({ ide: "claude-code", profile: "default", version: "1.0.0" })
    const b = samplePrompt({ ide: "opencode", profile: "strict", version: "1.0.0" })
    const c = samplePrompt({ promptId: "install-reqcoon", ide: "claude-code", version: "2.0.0" })
    for (const rec of [a, b, c]) {
      await service.putRecord(SAMPLE_ACCESS.developer, rec)
    }

    const http = await startRecordsHttpService({
      service,
      accesses: recordsAccessRegistry(Object.values(SAMPLE_ACCESS)),
    })
    try {
      const client = new RecordsClient({ endpoint: http.url, access: SAMPLE_ACCESS.cli.token })
      const filtered = await client.listPromptVersions({
        system: "cmoniq-site",
        promptId: "discover-cmoniq",
        ide: "opencode",
        profile: "strict",
        version: "1.0.0",
      })
      assert.equal(filtered.records.length, 1)
      assert.equal(filtered.records[0]?.id, b.id)

      const boundary = await openBenchmarkRecords("benchhound", {
        endpoint: http.url,
        access: SAMPLE_ACCESS.benchhound.token,
      })
      try {
        const found = await boundary.read({
          kind: "prompt-version",
          system: "cmoniq-site",
          promptId: "install-reqcoon",
          version: "2.0.0",
        })
        assert.equal(found.length, 1)
        assert.equal(found[0]?.record.id, c.id)
      } finally {
        boundary.close()
      }

      // Older peer advertising only benchmarkRecordsV1 fails closed on listPromptVersions, prompt ID, and version-name queries.
      const legacyHttp = await startRecordsHttpService({
        service: Object.assign(Object.create(Object.getPrototypeOf(service)), service, {
          version: async () => ({
            protocolVersion: 1,
            schemaVersion: 1,
            operations: ["health", "version", "putRecord", "getRecord", "listRecords"],
            capabilities: ["benchmarkRecordsV1"],
          }),
        }),
        accesses: recordsAccessRegistry(Object.values(SAMPLE_ACCESS)),
      })
      try {
        const legacyClient = new RecordsClient({ endpoint: legacyHttp.url, access: SAMPLE_ACCESS.cli.token })
        await assert.rejects(
          () => legacyClient.listPromptVersions({ system: "cmoniq-site" }),
          (error: unknown) => error instanceof RecordsCapabilityError && error.kind === "schema_version",
        )
        const legacyBoundary = await openBenchmarkRecords("benchhound", {
          endpoint: legacyHttp.url,
          access: SAMPLE_ACCESS.benchhound.token,
        })
        await assert.rejects(
          () => legacyBoundary.read({ id: a.id }),
          (error: unknown) => error instanceof RecordsCapabilityError && error.kind === "schema_version",
        )
        await assert.rejects(
          () => legacyBoundary.read({ kind: "system-version", system: "reqcoon", name: "0.4.0" }),
          (error: unknown) => error instanceof RecordsCapabilityError && error.kind === "schema_version",
        )
        legacyBoundary.close()
      } finally {
        await legacyHttp.close()
      }
    } finally {
      await http.close()
      store.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("prompt CLI put, list, show, and lockfile sync are idempotent", async () => {
  const dir = mkdtempSync(join(tmpdir(), "reqcoon-prompt-cli-"))
  const runJson = async <T>(action: string, args: Record<string, string | boolean>): Promise<T> => {
    const out: string[] = []
    await runPromptCommand(action, { ...args, workspace: dir, json: true }, (line) => out.push(line))
    return JSON.parse(out.join("\n")) as T
  }
  try {
    const promptFile = join(dir, "turn.txt")
    writeFileSync(promptFile, "Verify the workspace cleanly.\n")

    const putResult = await runJson<{ outcome: string; record: RecordsPromptVersionRecord }>("put", {
      system: "benchhound",
      "prompt-id": "verify-workspace",
      class: "functional-trial",
      version: "1.0.0",
      profile: "default",
      ide: "claude-code",
      file: promptFile,
      "expected-promise": "p1-clean-exit",
      "tool-version": "reqcoon=0.5.0",
    })
    assert.equal(putResult.outcome, "stored")
    assert.equal(putResult.record.contentHash, promptTurnsHash(["Verify the workspace cleanly.\n"]))
    assert.deepEqual(putResult.record.toolVersions, { reqcoon: "0.5.0" })

    const shown = await runJson<RecordsPromptVersionRecord>("show", { id: putResult.record.id })
    assert.equal(shown.id, putResult.record.id)

    const lockfile = join(dir, "install-prompts.lock.json")
    writeFileSync(
      lockfile,
      JSON.stringify({
        schemaVersion: 1,
        classes: ["discover", "install-single"],
        entryCount: 2,
        entries: [
          {
            promptId: "discover-cmoniq",
            class: "discover",
            version: "1.0.0",
            profile: "default",
            ide: "claude-code",
            toolVersions: { reqcoon: "0.5.0", rattorney: "0.4.1" },
            expectedPromises: ["p1-read-only-no-install-before-choice"],
            text: "My coding setup uses Claude Code. Help me choose one Cmoniq tool.",
          },
          {
            promptId: "install-reqcoon",
            class: "install-single",
            version: "1.0.0",
            profile: "strict",
            ide: "opencode",
            toolVersions: { reqcoon: "0.5.0" },
            expectedPromises: ["p1-runs-preflight-check"],
            turns: ["Check Node version first.", "Install @cmoniq/cmoniq-reqcoon@0.5.0."],
          },
        ],
      }),
    )
    const syncFirst = await runJson<{ total: number; stored: number; unchanged: number }>("sync", {
      lockfile,
      system: "cmoniq-site",
    })
    assert.deepEqual({ total: syncFirst.total, stored: syncFirst.stored, unchanged: syncFirst.unchanged }, { total: 2, stored: 2, unchanged: 0 })

    const syncSecond = await runJson<{ stored: number; unchanged: number }>("sync", {
      lockfile,
      system: "cmoniq-site",
    })
    assert.equal(syncSecond.stored, 0)
    assert.equal(syncSecond.unchanged, 2)

    const listed = await runJson<RecordsPromptVersionRecord[]>("list", {
      system: "cmoniq-site",
      "prompt-id": "discover-cmoniq",
      ide: "claude-code",
    })
    assert.equal(listed.length, 1)
    assert.equal(listed[0]?.promptId, "discover-cmoniq")
    assert.equal(listed[0]?.ide, "claude-code")
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("benchmark-setup validates optional promptVersionId and component systemVersionId against stored records", async () => {
  const service = new RecordsService({ store: new MemoryRecordsStore() })
  const baseVersion = sampleSystemVersion("0.5.0")
  const componentVersion = {
    ...sampleSystemVersionOf({ system: "rattorney", commit: "4".repeat(40) }),
    name: "0.4.1",
  }
  const prompt = samplePrompt({ system: "reqcoon", promptId: "functional-install", version: "1.0.0" })
  await service.putRecord(SAMPLE_ACCESS.recorder, baseVersion)
  await service.putRecord(SAMPLE_ACCESS.recorder, componentVersion)
  await service.putRecord(SAMPLE_ACCESS.developer, prompt)

  const baseSetup = sampleBenchmarkSetup()
  const withBindingsContent = {
    ...baseSetup,
    tasks: [{ ...baseSetup.tasks[0]!, promptVersionId: prompt.id }],
    settings: {
      ...baseSetup.settings,
      components: [{ name: "rattorney", version: "0.4.1", systemVersionId: componentVersion.id }],
    },
  }
  const { id: _ignored, ...withoutId } = withBindingsContent
  void _ignored
  const boundSetup: RecordsBenchmarkSetupRecord = {
    ...withoutId,
    id: expectedRecordId(withoutId),
  }

  const stored = await service.putRecord(SAMPLE_ACCESS.benchhound, boundSetup)
  assert.equal(stored.outcome, "stored")

  // Missing promptVersionId is refused with invalid_request.
  const missingPromptContent = {
    ...withoutId,
    tasks: [{ ...baseSetup.tasks[0]!, promptVersionId: `prompt-version:${"a".repeat(64)}` }],
  }
  await assert.rejects(
    () =>
      service.putRecord(SAMPLE_ACCESS.benchhound, {
        ...missingPromptContent,
        id: expectedRecordId(missingPromptContent),
      }),
    (error: unknown) => error instanceof RecordsInvalidRequestError,
  )

  // Missing component systemVersionId is refused with invalid_request.
  const missingCompContent = {
    ...withoutId,
    settings: {
      ...baseSetup.settings,
      components: [{ name: "rattorney", version: "0.4.1", systemVersionId: `system-version:${"b".repeat(64)}` }],
    },
  }
  await assert.rejects(
    () =>
      service.putRecord(SAMPLE_ACCESS.benchhound, {
        ...missingCompContent,
        id: expectedRecordId(missingCompContent),
      }),
    (error: unknown) => error instanceof RecordsInvalidRequestError,
  )
})
