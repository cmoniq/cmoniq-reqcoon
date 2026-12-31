import type { WorkspaceRecords } from "../records/workspace-records.js"

/**
 * What the read-only bridge needs to know.
 *
 * The bridge reads the records only from the service of the records: the caller hands
 * them over, or `refreshRecords` reads them for a tool call. Without them the records are unavailable — never
 * missing, never an empty list.
 */
export interface BridgeOptions {
  readonly workspaceRoot: string
  /**
   * The personal projects this caller allows: the projects the bridge may serve.
   */
  readonly allowProjects?: readonly string[]
  /** The records of the service, as the client may see them. */
  readonly records?: WorkspaceRecords
  /** Optional hook invoked before each MCP tool call: it reads the records, or reloads changed ones. */
  readonly refreshRecords?: () => Promise<WorkspaceRecords | undefined>
  /** Optional environment used to resolve registered tool UI links in `cmoniq-tools.json`. */
  readonly env?: NodeJS.ProcessEnv
}
