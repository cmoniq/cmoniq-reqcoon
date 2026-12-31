/**
 * The queries of a workspace: what reqcoon searches for and what it shows.
 *
 * The queries live in modules of their own, one concern each, because one file of them
 * grows; this module re-exports them, so that every caller keeps one import.
 */

export type {
  ChainNodeRef,
  QueryNodeKind,
  RequirementChainInfo,
  RequirementTestsInfo,
  SearchMatch,
  SearchRequirementsOptions,
  SearchRequirementsResult,
  ShownRequirementItem,
  ShowRequirementsOptions,
  ShowRequirementsResult,
} from "./query-types.js"

export { QUERY_NODE_KINDS } from "./query-types.js"

export { searchRequirements, formatSearchText } from "./search.js"
export { showRequirements } from "./show.js"
export {
  detectGitChangedPaths,
  formatChangeStartText,
  lookupChangeStart,
  type AffectedRequirementEntry,
  type ChangeStartOptions,
  type ChangeStartResult,
  type LinkedArtefactsBundle,
  type LinkedFilePresence,
  type LinkedWorkflowRef,
} from "./change-start.js"
export {
  formatRequirementHashesText,
  readRequirementTextHashes,
  selectManifestsForIds,
  type RequirementTextHashItem,
  type RequirementTextHashesOptions,
  type RequirementTextHashesResult,
} from "./requirement-hashes.js"

/**
 * The text of `reqcoon show`.
 *
 * It lives in a module of its own, because the command line is long enough without it;
 * the function is re-exported here, so that every caller keeps one import.
 */
export { formatShowText } from "./show-format.js"
