/**
 * The declaration and the record of the functional proof of a project.
 *
 * They live in a module of their own, because the types of the cockpit are many and a
 * file of them grows; `types.ts` re-exports them, so that every module that reads the
 * types of the cockpit keeps one import.
 */

/**
 * The class of a test.
 *
 * `unit_test` proves a requirement with the code alone — a fixture, a scratch world, a
 * double. `deployment_test` proves it on the running board, where the deployed state is
 * part of the proof. The class belongs to the test, not to the requirement: one
 * requirement can be proved by a test of either class, and the class says what the
 * verdict needs to exist.
 */
export type TestClass = "unit_test" | "deployment_test"

/** The two classes, in the order the cockpit shows them. */
export const TEST_CLASSES: readonly TestClass[] = ["unit_test", "deployment_test"]

/**
 * The release of the workspace a judgement belongs to.
 *
 * The tag is the name the release is fetched by; the revision is the commit the copy of
 * the workspace holds. A verdict that was produced at another release says nothing about
 * this one, so the report names the release it judged.
 */
export interface JudgedRelease {
  readonly tag: string
  readonly revision: string
  /** Optional human-readable name of the release version configuration. */
  readonly name?: string
}

/** Outcome of one functional test run. `error` means the run could not be carried out. */
export type TestRunStatus = "passed" | "failed" | "error"

/**
 * What the engine knows about the functional proof of one requirement.
 * `unknown` is the honest answer when no test run covers the requirement.
 */
export type SrqTestStatus = "passed" | "failed" | "unknown"

/** A test command bound to one requirement — the finer grain of the project-wide command. */
export interface SystemTestCase {
  readonly srq: string
  readonly command: string
  /** The class of this test: the code class unless the manifest says otherwise. */
  readonly class: TestClass
}

/**
 * Optional `[tests]` section of a project manifest: the functional proof of the alignment.
 * Absent means "this project declares no functional tests", not "the tests pass".
 */
export interface SystemTestConfig {
  /** Shell command that runs the project's functional tests. */
  readonly command: string
  /** Working directory of the command (absolute; the project root by default). */
  readonly cwd: string
  /** Seconds before the run is killed. */
  readonly timeoutSeconds: number
  /** The class of the project-wide run: the code class unless the manifest says otherwise. */
  readonly class: TestClass
  /** Per-requirement commands, run in addition to the project-wide one. */
  readonly cases: readonly SystemTestCase[]
}

/** Result of one requirement-bound test command. */
export interface TestCaseResult {
  readonly srq: string
  readonly status: "passed" | "failed"
  readonly exitCode: number
  readonly detail?: string
  /** The class of the test that produced this verdict. */
  readonly class?: TestClass
}

/** The recorded outcome of a project's functional test run. */
export interface TestResultFile {
  readonly schemaVersion: number
  readonly system: string
  readonly generatedAt: string
  readonly command: string
  readonly status: TestRunStatus
  readonly exitCode: number
  readonly durationMs: number
  /** Tail of the combined output — enough to read the failure, small enough to keep. */
  readonly output: string
  /** The class of the run: the code class unless the manifest says otherwise. */
  readonly class?: TestClass
  /** The release of the workspace the run was made against. */
  readonly release?: JudgedRelease
  readonly cases: readonly TestCaseResult[]
}
