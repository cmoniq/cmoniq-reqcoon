import {
  FILE_KINDS,
  FILE_KINDS_WITH_ALL,
  GAP_FILTERS,
  LIMIT_DEFAULT_GAPS,
  LIMIT_DEFAULT_SEARCH,
  LIMIT_MAXIMUM_GAPS,
  LIMIT_MAXIMUM_SEARCH,
  LIMIT_MINIMUM,
} from "./bridge-arguments.js"

/**
 * The tools of the read-only MCP server — their names and the schema of their arguments.
 *
 * The schema is the contract with the client: the names of the arguments, the ones that
 * are required and the values an argument may take. The bridge reads the arguments of a
 * call against that schema (`mcp-arguments.ts`), so the schema and the check of the
 * arguments cannot drift apart: a tool is named here and nowhere else.
 */

/** The name of the tool that summarizes the allowed projects. */
export const TOOL_PROJECT_SUMMARY = "reqcoon_project_summary"

/** The name of the tool that lists the gaps of a project. */
export const TOOL_LIST_GAPS = "reqcoon_list_gaps"

/** The name of the tool that digests the differences that the audits found. */
export const TOOL_CHECK_DRIFT = "reqcoon_check_drift"

/** The name of the tool that searches the requirements of the allowed projects. */
export const TOOL_SEARCH = "reqcoon_search"

/** The name of the tool that shows the requirements that were asked for. */
export const TOOL_SHOW = "reqcoon_show"

/** The schema of one argument of a tool. */
export interface ToolArgumentSchema {
  readonly type: "string" | "integer" | "array"
  readonly description: string
  readonly enum?: readonly string[]
  readonly minimum?: number
  readonly maximum?: number
  readonly minItems?: number
  readonly items?: { readonly type: "string" }
}

/** The schema of the arguments of a tool — the contract with the client. */
export interface ToolInputSchema {
  readonly type: "object"
  readonly additionalProperties: false
  readonly required?: readonly string[]
  readonly properties: Readonly<Record<string, ToolArgumentSchema>>
}

/** Standard MCP `_meta` payload keeping situational reporting tools behind Claude Code ToolSearch. */
const DEFERRED_CLAUDE_MCP_META = { "anthropic/alwaysLoad": false } as const

/** A tool of the read-only server, as the tools/list answer names it. */
export interface McpTool {
  readonly name: string
  readonly description: string
  readonly inputSchema: ToolInputSchema
  readonly annotations: {
    readonly readOnlyHint: boolean
    readonly destructiveHint: boolean
    readonly idempotentHint: boolean
  }
  readonly _meta?: Readonly<Record<string, unknown>>
}

/** The tool that summarizes the allowed projects. */
export const PROJECT_SUMMARY_TOOL: McpTool = {
  name: TOOL_PROJECT_SUMMARY,
  description:
    "Read-only summary of one allowlisted personal project (or all allowlisted personal projects) from Reqcoon.",
  inputSchema: {
    type: "object",
    additionalProperties: false,
    properties: {
      project: {
        type: "string",
        description: "Optional personal project id (e.g. 'marvin', 'hermes', 'board', 'simon-workbench').",
      },
    },
  },
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
  },
  _meta: DEFERRED_CLAUDE_MCP_META,
}

/** The tool that lists the gaps of a project. */
export const LIST_GAPS_TOOL: McpTool = {
  name: TOOL_LIST_GAPS,
  description:
    "Read-only list of the requirement gaps of an allowlisted personal project, as the records of the service hold them: drifted, not audited, outdated or with a review that does not fit the snapshot any more.",
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["project"],
    properties: {
      project: {
        type: "string",
        description: "Allowlisted personal project id (e.g. 'marvin', 'hermes', 'board').",
      },
      filter: {
        type: "string",
        enum: GAP_FILTERS,
        description: "Gap category filter (default: 'all').",
      },
      limit: {
        type: "integer",
        minimum: LIMIT_MINIMUM,
        maximum: LIMIT_MAXIMUM_GAPS,
        description: `Maximum number of gaps to return (default: ${LIMIT_DEFAULT_GAPS}).`,
      },
    },
  },
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
  },
  _meta: DEFERRED_CLAUDE_MCP_META,
}

/** The tool that digests the differences that the audits found. */
export const CHECK_DRIFT_TOOL: McpTool = {
  name: TOOL_CHECK_DRIFT,
  description:
    "Read-only digest of the differences that the audits of the allowlisted personal projects found.",
  inputSchema: {
    type: "object",
    additionalProperties: false,
    properties: {
      projects: {
        type: "array",
        items: { type: "string" },
        description: "Optional subset of allowlisted personal project ids to check.",
      },
    },
  },
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
  },
  _meta: DEFERRED_CLAUDE_MCP_META,
}

/** The tool that searches the requirements of the allowed projects. */
export const SEARCH_TOOL: McpTool = {
  name: TOOL_SEARCH,
  description:
    "Read-only search in the requirements of allowlisted personal projects, as the snapshot of the service holds them, by keyword and/or by the file that a requirement claims.",
  inputSchema: {
    type: "object",
    additionalProperties: false,
    properties: {
      project: {
        type: "string",
        description: "Optional allowlisted personal project id (e.g. 'reqcoon', 'rattorney', 'board').",
      },
      query: {
        type: "string",
        description: "Optional keyword matched against the ids and the wording of the requirements.",
      },
      path: {
        type: "string",
        description: "Optional file path (or fragment) for reverse lookup to the requirements claiming it.",
      },
      kind: {
        type: "string",
        enum: FILE_KINDS,
        description: "Optional kind of the file that the requirement claims.",
      },
      limit: {
        type: "integer",
        minimum: LIMIT_MINIMUM,
        maximum: LIMIT_MAXIMUM_SEARCH,
        description: `Maximum matches to return (default: ${LIMIT_DEFAULT_SEARCH}).`,
      },
    },
  },
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
  },
}

/** The tool that shows the requirements that were asked for. */
export const SHOW_TOOL: McpTool = {
  name: TOOL_SHOW,
  description:
    "Read-only detail view for one or more requirement IDs, as the records of the service hold them: the wording, the files the requirement claims, the audit and the review.",
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["ids"],
    properties: {
      ids: {
        type: "array",
        items: { type: "string" },
        minItems: 1,
        description: "One or more requirement IDs (e.g. ['SRQ-REQ-003', 'UC-REQ-001']).",
      },
      project: {
        type: "string",
        description: "Optional allowlisted personal project id to disambiguate shared IDs like UC-REQ-001.",
      },
      files: {
        type: "string",
        enum: FILE_KINDS_WITH_ALL,
        description: "Which files of the requirement are shown (default: 'all').",
      },
    },
  },
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
  },
}

/** The tools of the read-only server, in the order the tools/list answer names them. */
export const READONLY_MCP_TOOLS: readonly McpTool[] = [
  PROJECT_SUMMARY_TOOL,
  LIST_GAPS_TOOL,
  CHECK_DRIFT_TOOL,
  SEARCH_TOOL,
  SHOW_TOOL,
]

/** The tool of the server that carries a name — the lookup of the names of the tools. */
export const TOOLS_BY_NAME: ReadonlyMap<string, McpTool> = new Map(
  READONLY_MCP_TOOLS.map((tool) => [tool.name, tool]),
)
