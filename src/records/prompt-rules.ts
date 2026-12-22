import { checkRecordsRead } from "./access.js"
import type { RecordsAccess } from "./access.js"
import {
  RecordsConflictError,
  RecordsForbiddenError,
  RecordsInvalidRequestError,
} from "./errors.js"
import type { RecordsPromptVersionRecord } from "./prompt-model.js"
import { checkRecordsSecrets } from "./secret-check.js"
import type { RecordsStore } from "./store.js"

/**
 * Lifecycle, secret-scanning, and uniqueness rules for `prompt-version` records (SRQ-REQ-090).
 */
export async function checkPromptVersionRules(
  store: RecordsStore,
  access: RecordsAccess,
  record: RecordsPromptVersionRecord,
): Promise<void> {
  const texts = [
    ...record.turns.map((text) => ({ text })),
    { text: record.promptId },
    { text: record.promptClass },
    { text: record.profile },
    { text: record.ide },
    ...(record.expectedPromises ?? []).map((text) => ({ text })),
  ]
  const secretCheck = checkRecordsSecrets(texts)
  if (!secretCheck.ok) {
    throw new RecordsInvalidRequestError(
      `the prompt version carries a ${secretCheck.category} and is refused`,
      [{ field: "turns", expected: "no credential in prompt content" }],
    )
  }

  if (record.previous !== null) {
    const previous = await store.get(record.previous)
    if (!previous || previous.value.kind !== "prompt-version") {
      throw new RecordsInvalidRequestError(
        "the prompt version references a previous prompt version that is not stored",
        [{ field: "previous", expected: "a stored prompt-version record" }],
      )
    }
    const readable = checkRecordsRead(access, previous.value.system)
    if (!readable.ok) {
      throw new RecordsForbiddenError(
        "the client may only reference a previous prompt version of its own projects",
      )
    }
  }

  const existing = await store.list({
    kind: "prompt-version",
    system: record.system,
    promptId: record.promptId,
    profile: record.profile,
    ide: record.ide,
    version: record.version,
    limit: 2,
  })
  for (const candidate of existing.records) {
    if (candidate.kind !== "prompt-version") continue
    if (candidate.id === record.id) continue
    throw new RecordsConflictError(
      `prompt version ${record.system}/${record.promptId}@${record.version} (${record.profile}/${record.ide}) already exists with different content (${candidate.id})`,
    )
  }
}
